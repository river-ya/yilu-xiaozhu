// 益路小助 - 统一 AI 网关调用层（云端模型 + 本地示例兜底）
const { sanitizePlainText } = require('./text');

/**
 * 本地示例生成器（云服务未接入时展示标准效果）
 */
function buildLocalDemoResult(action, payload) {
  if (action === 'chat') {
    const q = String((payload && payload.text) || '').trim();
    if (payload && payload.imageBase64) {
      return {
        isDemo: true,
        provider: '示例',
        title: '图片解读',
        text: '已收到您的照片。以下是照片重点整理：\n\n1. 建议重点核对纸张顶部的标题与落款时间；\n2. 如果是药盒或说明书，请重点看清每日服用次数与每次剂量；\n3. 您也可以切换到下方“功能”里的“拍照识字”按类型专项查看。'
      };
    }
    if (q.includes('通知') || q.includes('活动')) {
      return {
        isDemo: true,
        provider: '示例',
        title: '回复',
        text: '【活动通知】\n各位老师、邻里朋友：\n本周将开展社区交流活动，请大家提前安排好时间，准时到场参加。出行注意安全，建议随身带好水杯与常用物品。收到请回复“收到”，感谢配合。\n\n如需按具体时间地点定制，直接告诉我详情即可修改。'
      };
    }
    if (q.includes('药') || q.includes('血压') || q.includes('健康')) {
      return {
        isDemo: true,
        provider: '示例',
        title: '回复',
        text: '看懂药盒和说明书，主要盯住这三处：\n\n1. 【用法用量】：看清是一日几次、每次几片，饭前还是饭后吃；\n2. 【禁忌与不良反应】：留意有没有忌口（如忌酒）或慎用人群；\n3. 【有效期】：过期药品请勿服用。\n\n具体用药请务必以医生或药师嘱咐为准。'
      };
    }
    return {
      isDemo: true,
      provider: '示例',
      title: '回复',
      text: `收到您的提问：“${q || '你好'}”。\n\n我可以帮您起草微信群通知、梳理政策要点、解答日常疑问，您也可以直接点左下角相机发照片让我读字，或者切换到底部“功能”栏目使用专项工具。`
    };
  }

  if (action === 'write_notice') {
    const templateId = payload.templateId || 'group_notice';
    const userText = (payload.text || '').trim();
    if (templateId === 'science_speech') {
      return {
        isDemo: true,
        provider: '示例',
        title: '科普讲稿草稿',
        text: [
          '各位老同志、社区居民朋友，大家好：',
          '很高兴今天和大家一起交流日常生活中的实用知识。',
          userText ? `围绕“${userText}”，我先和大家分享三个要点：` : '先和大家分享三个要点：',
          '1. 养成规律作息和饮食习惯，重在日常坚持；',
          '2. 重要事项及时记下，按时落实不遗漏；',
          '3. 遇到拿不准的问题，及时咨询社区工作人员或专业医生，切勿轻信陌生人推销。',
          '谢谢大家，欢迎一起交流讨论。'
        ].join('\n\n')
      };
    }
    if (templateId === 'event_invite') {
      return {
        isDemo: true,
        provider: '示例',
        title: '活动邀请草稿',
        text: [
          '各位老同事、老朋友：',
          '诚挚邀请您参加本次集体活动。',
          `活动安排：${userText || '社区便民咨询与交流活动'}`,
          '温馨提示：',
          '1. 请合理安排出行时间，注意交通安全；',
          '2. 建议随身携带水杯和常用物品；',
          '3. 确认参加请在群内回复“参加”。',
          '期待与大家相聚。'
        ].join('\n\n')
      };
    }
    return {
      isDemo: true,
      provider: '示例',
      title: '群通知草稿',
      text: [
        '【通知】',
        '各位老师、老同志：',
        `现将相关安排通知如下：${userText || '请准时参加近期社区交流活动。'}`,
        '注意事项：',
        '1. 请提前 10 分钟到场签到；',
        '2. 随身带好水杯与随身物品，注意天气变化；',
        '3. 如有特殊情况无法到场，请提前在群内说明。',
        '收到请回复“收到”，感谢配合。'
      ].join('\n\n')
    };
  }

  if (action === 'speech_to_text') {
    return {
      isDemo: true,
      provider: '提示',
      title: '语音转文字',
      text: ''
    };
  }

  if (action === 'antifraud_check') {
    const q = String((payload && payload.text) || '');
    const isHigh = /转账|验证码|安全账户|医保停用|领补贴|中奖|链接|点击/.test(q);
    return {
      isDemo: true,
      provider: '示例',
      riskLevel: isHigh ? 'high' : 'medium',
      title: '反诈核查结果',
      text: isHigh
        ? '【高风险】\n【一句话判断】极有可能属于电信网络诈骗，切勿操作！\n【可疑疑点】1. 冒充官方或以紧急/领钱为诱饵催促操作；2. 索要验证码、点击陌生链接或要求转账。\n【应对建议】1. 立即挂断或拉黑，绝不转账、不填密码；2. 如有疑问请直接联系子女、社区或拨打 96110 反诈专线。'
        : '【中风险】\n【一句话判断】信息真实性尚难确认，建议先核实后再做决定。\n【应对建议】1. 凡涉及钱财、银行卡或点击陌生网页，一律先找家人或官方电话核实；2. 可随时拨打 96110 咨询。'
    };
  }

  if (action === 'polish_diary') {
    const text = String((payload && payload.text) || '').trim();
    return {
      isDemo: true,
      provider: '示例',
      title: '日记润色',
      text: text || '今天天气晴朗，心情舒畅，记下这平淡而温暖的一天。'
    };
  }

  if (action === 'parse_medicine') {
    return {
      isDemo: true,
      provider: '示例',
      title: '药盒识别',
      parsed: { name: '请核对药名', dosage: '每次1片，饭后温水服用', note: '以药盒和医嘱为准' },
      text: ''
    };
  }

  if (action === 'policy_explain') {
    const q = String((payload && payload.text) || '').trim();
    return {
      isDemo: true,
      provider: '示例',
      title: '政策要点解读',
      text: [
        '【一句话看懂】',
        q ? `关于“${q.slice(0, 26)}”，这是一项便民保障与服务政策，重点在于简化办理手续、减轻个人负担。` : '这是一项面向居民的便民保障政策，重点在于简化手续、提升服务便利度。',
        '【与您有什么关系】',
        '1. 符合年龄或参保条件的居民可按规定申请享受；',
        '2. 各地具体补贴金额与报销比例略有差异，以当地社区或单位最新通知为准。',
        '【怎么办理与注意事项】',
        '1. 携带本人身份证、社保卡前往社区便民服务中心咨询办理，或请家人协助在官方政务小程序提交；',
        '2. 办理通常不收取额外中介费；',
        '3. 收到陌生短信链接或要求先转账的电话，请务必先与社区工作人员核实。'
      ].join('\n\n')
    };
  }

  if (action === 'read_image') {
    const docType = payload.docType || 'medicine';
    if (docType === 'medicine') {
      return {
        isDemo: true,
        provider: '示例',
        title: '药盒 / 说明书重点',
        text: [
          '【药品用途】',
          '常规口服药品说明示例（具体成分与主治请以实拍药盒正文为准）。',
          '【用法用量】',
          '1. 通常为饭后温水送服，具体剂量与每日次数请对照包装或处方；',
          '2. 切勿自行加大剂量，漏服后不要一次补服双倍。',
          '【注意事项】',
          '1. 服药期间避免饮酒及辛辣生冷食物；',
          '2. 如出现头晕、皮疹或胃部不适，请及时停药并咨询医生；',
          '3. 密封置于阴凉干燥处保存，使用前请核对有效期。'
        ].join('\n\n')
      };
    }
    return {
      isDemo: true,
      provider: '示例',
      title: '文件 / 通知重点',
      text: [
        '【主要内容】',
        '该文件为常规事务办理通知示例，核心涉及办理时间与所需材料。',
        '【关键时间与地点】',
        '请重点核对纸张上方标题及文末落款处的截止日期、窗口地址与联系电话。',
        '【办理准备】',
        '1. 提前准备好需要查验的证件原件及复印件；',
        '2. 涉及缴费或转账事项，请务必通过社区或单位官方渠道核实。'
      ].join('\n\n')
    };
  }

  return {
    isDemo: true,
    provider: '示例',
    title: '整理结果',
    text: '内容已生成，请核对后使用。'
  };
}

/**
 * 统一调用云函数 ai-gateway
 */
function callAIGateway(action, payload) {
  const app = getApp();
  const canUseCloud = !!(wx.cloud && app && app.globalData && app.globalData.cloudReady);

  if (!canUseCloud) {
    return new Promise((resolve) => {
      setTimeout(() => {
        const demo = buildLocalDemoResult(action, payload);
        resolve({
          ok: true,
          ...demo,
          text: sanitizePlainText(demo.text)
        });
      }, 350);
    });
  }

  return wx.cloud
    .callFunction({
      name: 'ai-gateway',
      data: { action, payload }
    })
    .then((res) => {
      const result = (res && res.result) || {};
      if (!result.ok) {
        throw new Error(result.message || '处理失败，请稍后重试。');
      }
      return {
        ok: true,
        isDemo: !!result.isDemo,
        provider: result.provider || '',
        title: result.title || '整理结果',
        parsed: result.parsed || null,
        riskLevel: result.riskLevel || '',
        text: sanitizePlainText(result.text || '')
      };
    })
    .catch((err) => {
      console.warn('调用云函数失败：', err);
      const errMsg = (err && err.errMsg) || (err && err.message) || '';
      if (errMsg.includes('FUNCTION_NOT_FOUND') || errMsg.includes('cloud.callFunction:fail')) {
        const demo = buildLocalDemoResult(action, payload);
        return {
          ok: true,
          ...demo,
          text: sanitizePlainText(demo.text)
        };
      }
      throw new Error(errMsg || '网络异常，请稍后重试。');
    });
}

module.exports = {
  callAIGateway,
  buildLocalDemoResult
};
