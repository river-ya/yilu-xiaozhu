// 益路小助 - 微信云函数统一 AI 网关入口
const cloud = require('wx-server-sdk');
const {
  buildChatMessages,
  buildNoticeMessages,
  buildReaderMessages,
  buildPolicyMessages,
  buildDiaryPolishMessages,
  buildParseMedicineMessages,
  buildAntifraudMessages,
  sanitizeOutput
} = require('./prompts');
const { callWithFallback, transcribeAudioWithZhipu } = require('./providers');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 轻量单实例每日限流（防止接口被刷，生产环境可平滑接入云数据库持久化计数）
const dailyCounter = new Map();
const MAX_DAILY_CALLS = Number(process.env.DAILY_LIMIT_PER_USER || 30);

function checkAndIncQuota(openid) {
  if (!openid) return true;
  const today = new Date().toISOString().slice(0, 10);
  const key = `${openid}_${today}`;
  const used = dailyCounter.get(key) || 0;
  if (used >= MAX_DAILY_CALLS) return false;
  dailyCounter.set(key, used + 1);
  return true;
}

async function checkTextSafety(content, openid) {
  if (!content || !openid) return true;
  try {
    const res = await cloud.openapi.security.msgSecCheck({
      content: content.slice(0, 2000),
      version: 2,
      scene: 1,
      openid
    });
    const suggest = res && res.result && res.result.suggest;
    return !suggest || suggest === 'pass';
  } catch (err) {
    // 开发者工具或未配置权限时不阻断体验，记录日志供排查
    console.warn('msgSecCheck 跳过或未开通：', err && err.message);
    return true;
  }
}

function buildCloudDemoFallback(action, payload) {
  if (action === 'chat') {
    const q = String((payload && payload.text) || '').trim();
    if (payload && payload.imageBase64) {
      return {
        title: '图片解读',
        text: '已收到您发送的图片。接入云端识别服务后，这里会直接为您提炼图片中的重点文字与注意事项。您也可以点底部“功能”栏目使用专项拍照识字。'
      };
    }
    return {
      title: '回复',
      text: q
        ? `已收到您的提问“${q.slice(0, 24)}”。\n\n我可以帮您整理微信群通知、解读文件要点、说明常见生活问题，您也可以随时点击下方“功能”栏目使用专项工具。`
        : '您好，请问有什么可以帮您？可以直接打字或说话告诉我。'
    };
  }
  if (action === 'policy_explain') {
    const q = String((payload && payload.text) || '').trim();
    return {
      title: '政策要点解读',
      text: `【一句话看懂】\n关于“${q.slice(0, 20) || '该项政策'}”，核心是便民惠民、减少跑腿。\n\n【与您有什么关系】\n符合条件的居民或退休人员可按规定享受对应保障，具体标准以当地社区公告为准。\n\n【怎么办理与注意事项】\n1. 提前准备好身份证、社保卡原件；\n2. 可到社区便民服务中心或通过官方政务平台办理；\n3. 涉及转账或验证码的陌生来电，请务必向社区核实。`
    };
  }
  if (action === 'read_image') {
    return {
      title: '拍照识字示例',
      text: '【主要内容】\n图片识别服务尚未完成后台配置，请联系管理员在云端填入服务密钥。'
    };
  }
  const text = String((payload && payload.text) || '').trim();
  return {
    title: '通知草稿',
    text: `【通知】\n各位老师、老同志：\n${text || '请准时参加近期社区交流活动。'}\n请提前安排好时间，注意出行安全，收到请回复“收到”。`
  };
}

exports.main = async (event) => {
  const { action, payload = {} } = event || {};
  const wxContext = cloud.getWXContext ? cloud.getWXContext() : {};
  const openid = wxContext.OPENID || '';

  if (!checkAndIncQuota(openid)) {
    return {
      ok: false,
      message: '今日使用次数已达上限，请明日再试。'
    };
  }

  try {
    if (action === 'chat') {
      const userText = String(payload.text || '').trim();
      const hasImage = !!(payload.imageBase64 && typeof payload.imageBase64 === 'string');
      if (!userText && !hasImage) {
        return { ok: false, message: '请输入您想问的内容，或发送一张照片。' };
      }
      if (userText) {
        const safe = await checkTextSafety(userText, openid);
        if (!safe) {
          return { ok: false, message: '输入内容不符合安全规范，请修改后重试。' };
        }
      }

      const messages = buildChatMessages(payload);
      const res = await callWithFallback({
        messages,
        capability: hasImage ? 'vision' : 'text'
      });

      if (!res.configured) {
        const demo = buildCloudDemoFallback(action, payload);
        return { ok: true, isDemo: true, provider: res.provider, ...demo };
      }
      return {
        ok: true,
        isDemo: false,
        provider: res.provider,
        title: '回复',
        text: sanitizeOutput(res.text)
      };
    }

    if (action === 'write_notice') {
      const userText = String(payload.text || '').trim();
      if (!userText) {
        return { ok: false, message: '请先输入或语音口述内容。' };
      }
      const safe = await checkTextSafety(userText, openid);
      if (!safe) {
        return { ok: false, message: '输入内容不符合安全规范，请修改后重试。' };
      }

      const messages = buildNoticeMessages(payload);
      const res = await callWithFallback({ messages, capability: 'text' });

      if (!res.configured) {
        const demo = buildCloudDemoFallback(action, payload);
        return { ok: true, isDemo: true, provider: res.provider, ...demo };
      }
      return {
        ok: true,
        isDemo: false,
        provider: res.provider,
        title: `${payload.templateName || '文稿'}草稿`,
        text: sanitizeOutput(res.text)
      };
    }

    if (action === 'policy_explain') {
      const userText = String(payload.text || '').trim();
      const hasImage = !!(payload.imageBase64 && typeof payload.imageBase64 === 'string');
      if (!userText && !hasImage) {
        return { ok: false, message: '请先输入政策内容、语音提问或拍摄政策文件。' };
      }
      if (userText) {
        const safe = await checkTextSafety(userText, openid);
        if (!safe) {
          return { ok: false, message: '输入内容不符合安全规范，请修改后重试。' };
        }
      }

      const messages = buildPolicyMessages(payload);
      const res = await callWithFallback({
        messages,
        capability: hasImage ? 'vision' : 'text'
      });

      if (!res.configured) {
        const demo = buildCloudDemoFallback(action, payload);
        return { ok: true, isDemo: true, provider: res.provider, ...demo };
      }
      return {
        ok: true,
        isDemo: false,
        provider: res.provider,
        title: '政策要点解读',
        text: sanitizeOutput(res.text)
      };
    }

    if (action === 'read_image') {
      if (payload.demoOnly) {
        const demo = buildCloudDemoFallback(action, payload);
        return { ok: true, isDemo: true, provider: '示例', ...demo };
      }
      if (!payload.imageBase64 || typeof payload.imageBase64 !== 'string') {
        return { ok: false, message: '未检测到照片，请重新拍摄。' };
      }

      const messages = buildReaderMessages(payload);
      const res = await callWithFallback({ messages, capability: 'vision' });

      if (!res.configured) {
        const demo = buildCloudDemoFallback(action, payload);
        return { ok: true, isDemo: true, provider: res.provider, ...demo };
      }
      return {
        ok: true,
        isDemo: false,
        provider: res.provider,
        title: `${payload.docTypeName || '图片'}重点`,
        text: sanitizeOutput(res.text)
      };
    }

    if (action === 'polish_diary') {
      const text = String(payload.text || '').trim();
      if (!text) return { ok: false, message: '请先输入或口述一段日记内容。' };
      const safe = await checkTextSafety(text, openid);
      if (!safe) return { ok: false, message: '内容不符合安全规范，请修改后重试。' };

      const messages = buildDiaryPolishMessages(payload);
      const res = await callWithFallback({ messages, capability: 'text' });
      if (!res.configured) {
        return { ok: true, isDemo: true, provider: res.provider, title: '日记润色', text };
      }
      return {
        ok: true,
        isDemo: false,
        provider: res.provider,
        title: '日记润色',
        text: sanitizeOutput(res.text)
      };
    }

    if (action === 'parse_medicine') {
      if (!payload.imageBase64) return { ok: false, message: '未检测到药盒照片，请重新拍摄。' };
      const messages = buildParseMedicineMessages(payload);
      const res = await callWithFallback({ messages, capability: 'vision' });
      if (!res.configured) {
        return {
          ok: true,
          isDemo: true,
          provider: res.provider,
          parsed: { name: '', dosage: '', note: '' },
          text: ''
        };
      }
      let parsed = { name: '', dosage: '', note: '' };
      try {
        const cleaned = String(res.text || '').replace(/```json|```/gi, '').trim();
        const match = cleaned.match(/\{[\s\S]*\}/);
        const obj = JSON.parse(match ? match[0] : cleaned);
        parsed = {
          name: String(obj.name || '').trim().slice(0, 30),
          dosage: String(obj.dosage || '').trim().slice(0, 40),
          note: String(obj.note || '').trim().slice(0, 60)
        };
      } catch (e) {
        parsed.note = sanitizeOutput(res.text).slice(0, 60);
      }
      return { ok: true, isDemo: false, provider: res.provider, parsed, text: parsed.name };
    }

    if (action === 'antifraud_check') {
      const text = String(payload.text || '').trim();
      const hasImg = !!(payload.imageBase64 && typeof payload.imageBase64 === 'string');
      if (!text && !hasImg) {
        return { ok: false, message: '请先输入可疑文字或上传聊天/短信截图。' };
      }
      if (text) {
        const safe = await checkTextSafety(text, openid);
        if (!safe) return { ok: false, message: '内容不符合安全规范，请修改后重试。' };
      }

      const messages = buildAntifraudMessages(payload);
      const res = await callWithFallback({ messages, capability: hasImg ? 'vision' : 'text' });
      if (!res.configured) {
        return {
          ok: true,
          isDemo: true,
          provider: res.provider,
          riskLevel: 'medium',
          text: '【中风险】\n【一句话判断】涉及陌生通知或资金操作，务必提高警惕。\n【应对建议】1. 不轻信陌生链接与验证码索要；2. 先与子女或社区核实，可拨打 96110 反诈专线咨询。'
        };
      }
      const clean = sanitizeOutput(res.text);
      let riskLevel = 'medium';
      if (clean.includes('【高风险】') || clean.includes('高风险')) riskLevel = 'high';
      else if (clean.includes('【低风险】') || clean.includes('低风险')) riskLevel = 'low';
      return { ok: true, isDemo: false, provider: res.provider, riskLevel, text: clean };
    }

    if (action === 'speech_to_text') {
      const b64 = String(payload.audioBase64 || '').replace(/^data:audio\/[^;]+;base64,/, '');
      if (!b64) return { ok: false, message: '未收到录音内容，请重新说话。' };
      const format = payload.format === 'wav' ? 'wav' : 'mp3';
      const audioBuffer = Buffer.from(b64, 'base64');
      if (audioBuffer.length < 300) {
        return { ok: false, message: '说话时间太短，请多说几个字哦。' };
      }

      const res = await transcribeAudioWithZhipu({
        audioBuffer,
        filename: `voice.${format}`,
        mimeType: format === 'wav' ? 'audio/wav' : 'audio/mpeg'
      });

      if (!res.configured) {
        return { ok: false, message: '尚未配置智谱 API Key，暂无法云端语音转文字。' };
      }
      return { ok: true, isDemo: false, provider: res.provider, text: res.text || '' };
    }

    return { ok: false, message: '暂不支持该操作，请稍后重试。' };
  } catch (err) {
    console.error('ai-gateway 执行异常：', err);
    return {
      ok: false,
      message: '当前服务繁忙，请稍后重试。'
    };
  }
};
