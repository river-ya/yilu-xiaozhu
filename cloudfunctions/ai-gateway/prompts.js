// 益路小助 - 云端适老化系统提示词与输出清洗器

const DIALECT_CORRECTION_GUIDE = [
  '【重要：语音同音/方言错别字必须先纠正再写】',
  '输入来自带湖北等地方言口音（平翘舌 z/zh、c/ch、s/sh，前后鼻音 n/ng，n/l，h/f 混淆）的老年人语音转写，里面常有不通顺的谐音错别字。',
  '你必须先在心里把不通顺的词按生活常识纠成正确汉字，再输出最终文稿，严禁照抄谐音错字！',
  '纠偏示范：“色区/社去”→“社区”，“义整/一诊”→“义诊”，“老华镜/老话镜”→“老花镜”，“吓周/下走”→“下周”，“那药/拿要”→“拿药”，“讲坐/讲作”→“讲座”。'
].join('\n');

const COMMON_STYLE_RULES = [
  '输出必须是干净的中文纯文本，严禁使用任何 Markdown 符号（严禁出现 **、###、```、---、> 等符号）。',
  '语言自然得体、亲切简洁，直接可用于微信群转发，严禁出现“[您的名字]”“[时间]”“祝好”等占位符或英文翻译腔。',
  '段落短小清晰，善用“1. 2. 3.”分点，不要长篇大论堆砌专业术语。',
  DIALECT_CORRECTION_GUIDE
].join('\n');

function buildNoticeMessages(payload) {
  const templateId = payload.templateId || 'group_notice';
  const userText = String(payload.text || '').trim();

  const roleMap = {
    group_notice: '你是一位细心贴心的微信群通知起草助手。请根据用户口述要点，写一则格式整齐、亲切礼貌、可直接发到微信群的通知，结尾加上“收到请回复”等温馨提示。',
    science_speech: '你是一位擅长社区科普的老教授助理。请根据用户口述主题，写一段 2~3 分钟通俗易懂、有温度的科普宣讲开场白与核心三点，方便老人直接照着念。',
    event_invite: '你是一位热情周到的活动组织助手。请根据用户口述要点，写一则真诚温暖的活动邀请函，包含时间地点提示和出行安全温馨提醒。'
  };

  const systemPrompt = `${roleMap[templateId] || roleMap.group_notice}\n${COMMON_STYLE_RULES}`;
  const userPrompt = [
    '请按以下两步处理这段口述内容（只输出最终成品，不要输出分析过程）：',
    '第一步：先纠正其中因方言口音或语音识别产生的谐音错别字（把不通顺的词改回符合生活常识的正确汉字）；',
    '第二步：整理成可直接发微信群的完整文稿，不要加“[您的名字]”这类占位符，也不要凭空编造未提到的日期或金额。',
    `口述原文：${userText}`
  ].join('\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ];
}

function buildReaderMessages(payload) {
  const docType = payload.docType || 'auto';
  const imageBase64 = payload.imageBase64 || '';

  const instructionMap = {
    auto: [
      '请先自动判断这张照片是什么内容，再按对应重点用大白话给长辈讲清楚：',
      '- 如果是药盒或药品说明书，请按【这是什么药】【怎么吃、吃多少】【要注意什么】三段写清，严禁做医疗诊断，结尾提醒“以医生或药师嘱咐为准”。',
      '- 如果是纸质通知或文件，请按【一句话说清】【关键时间与地点】【需要准备什么】三段写清，涉及收费转账提醒先核实官方渠道。',
      '- 如果是其他包装或单据，提炼最重要的 3~5 条信息。',
      '如果图片太模糊或反光看不清，温和提醒开灯放平重拍。'
    ].join('\n'),
    medicine: [
      '请仔细识别图片中的药盒或药品说明书文字，用大白话分三段给老年人讲清楚：',
      '【这是什么药】用一句话说清用途。',
      '【怎么吃、吃多少】准确列出用法用量（看不清的地方明确说“图里没拍清，请核对药盒原文”）。',
      '【要特别注意什么】列出禁忌、不良反应提醒与有效期。',
      '严禁做医疗诊断，结尾必须提醒“请以医生或药师嘱咐为准”。'
    ].join('\n'),
    document: [
      '请仔细识别图片中的纸质通知或文件文字，用大白话分三段给老人或乡镇干部提炼重点：',
      '【一句话说清】这份文件讲什么事。',
      '【关键时间与地点】列出截止日期、时间地点或联系电话。',
      '【需要您做什么】分点写清要带什么材料、怎么办理；若涉及收费转账，务必提醒先核实官方渠道。'
    ].join('\n'),
    general: [
      '请仔细识别图片中的文字，用大白话提炼最重要的 3~5 条核心信息，方便老年人一看就懂。',
      '如果图片太模糊或反光看不清，请温和提醒用户开灯放平重新拍一张。'
    ].join('\n')
  };

  const systemPrompt = `你是一位耐心的老年人读图小助手。\n${COMMON_STYLE_RULES}`;
  const textInstruction = instructionMap[docType] || instructionMap.general;

  return [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: [
        { type: 'text', text: textInstruction },
        { type: 'image_url', image_url: { url: imageBase64 } }
      ]
    }
  ];
}

function sanitizeOutput(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, (b) => b.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, ''))
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*---+\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildChatMessages(payload) {
  const userText = String((payload && payload.text) || '').trim();
  const imageBase64 = (payload && payload.imageBase64) || '';
  const history = Array.isArray(payload && payload.history) ? payload.history.slice(-6) : [];

  const systemPrompt = [
    '你是“益路小助”微信小程序的智能助手（湖北省老教授协会“科技益路行”志愿服务推出），主要服务退休老教授和基层工作人员。',
    '【本小程序功能速查（仅在用户询问小程序怎么用时参考，切忌动不动长篇背诵说明书，也不要推荐百度/讯飞等外部软件）】',
    '- 底部三栏：“对话”（当前页，可打字、点麦克风说话、点相机拍图提问；顶部可看历史、开新对话、切特大字）、“功能”和“益智”。',
    '- “功能”栏含 8 个工具：语音写通知、拍照识字、政策解读、防诈骗查一查、老照片修复、日记本（含月历/多图/原声）、吃药提醒（支持多时段打卡与日历响铃）、亲情呼叫卡（一键拨号），以及历史记录。',
    '- “益智”栏含 4 款适老游戏：中国象棋（人机/面对面/联机，支持选执红或执黑及复盘）、五子棋（人机/面对面/联机，支持选执黑或执白及复盘）、成语填字（120关免打字点选）、汉诺塔（带清晰规则引导与步数提示）。',
    '【自然对话原则】',
    '1. 像贴心的晚辈或同事一样直接、简短、自然地回答，先用一两句大白话说清核心意思，不要一上来就列长篇 1、2、3、4 说明书。',
    '2. 当用户用方言或口语问得比较简短（例如“通知是要做啥子累”），要同时体会可能的两种意思：既简短说明写通知功能是帮他把口述整理成群通知的，也温和问一句“如果您手头有份通知想看懂要办啥事，可以直接发文字或拍张照给我”。',
    '3. 只有用户明确问具体操作步骤时，才简洁给出 2~3 步指引。',
    '4. 涉及用药健康不做医疗诊断、提醒遵医嘱；涉及转账缴费提醒核实官方渠道。',
    COMMON_STYLE_RULES
  ].join('\n');

  const msgs = [{ role: 'system', content: systemPrompt }];
  for (const item of history) {
    if (!item || !item.content) continue;
    const role = item.role === 'assistant' ? 'assistant' : 'user';
    msgs.push({ role, content: String(item.content).slice(0, 600) });
  }

  if (imageBase64) {
    msgs.push({
      role: 'user',
      content: [
        { type: 'text', text: userText || '请帮我看看这张图片里的主要内容，用清晰简洁的话讲重点。' },
        { type: 'image_url', image_url: { url: imageBase64 } }
      ]
    });
  } else {
    msgs.push({ role: 'user', content: userText });
  }
  return msgs;
}

function buildPolicyMessages(payload) {
  const userText = String((payload && payload.text) || '').trim();
  const imageBase64 = (payload && payload.imageBase64) || '';

  const systemPrompt = [
    '你是一位耐心清晰的惠民政策与科普解读助手，专门帮退休老教授和基层干部把复杂的政策文件、公告或生活知识翻译成通俗易懂的要点。',
    '请严格按以下三段结构输出，每段简明扼要、重点突出：',
    '【一句话看懂】用一两句大白话说清核心意思。',
    '【与您有什么关系】说明适用人群、申请条件、待遇变化或实际影响。',
    '【怎么办理与注意事项】按 1. 2. 3. 写清需要准备的材料、办理渠道；必须明确提醒“涉及收费、转账或填写银行卡密码，请务必通过社区或单位官方渠道核实，切勿轻信陌生电话与链接”。',
    '如果各地细则可能存在差异，请温和提示“具体标准以当地社区、社保或相关部门最新通知为准”。',
    COMMON_STYLE_RULES
  ].join('\n');

  if (imageBase64) {
    return [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText ? `请结合这张政策文件照片和我的问题进行解读：${userText}` : '请仔细阅读这张政策或公告照片，按三段式给我讲清楚重点和办事步骤。' },
          { type: 'image_url', image_url: { url: imageBase64 } }
        ]
      }
    ];
  }

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `请用通俗清晰的三段式帮我解读以下政策或问题：\n${userText}` }
  ];
}

function buildDiaryPolishMessages(payload) {
  const text = String((payload && payload.text) || '').trim();
  const mood = String((payload && payload.mood) || '随笔').trim();
  const systemPrompt = [
    '你是一位克制、务实的文字整理助手，帮助用户把日常随笔和日记改得通顺自然。',
    '核心要求：',
    '1. 严格忠于原文事实与原意，只做错别字纠正、标点整理和语病顺句，保持第一人称质朴口吻。',
    '2. 字数与原文基本相当（原文只有一两句就只输出一两句），严禁擅自脑补细节、强行扩写成长篇散文。',
    '3. 严禁使用“岁月静好、时光荏苒、心中涌起一阵暖流、平淡生活里的微光”等矫情或 AI 套话。',
    COMMON_STYLE_RULES
  ].join('\n');
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `心情标签参考：“${mood}”。请轻度润色下面这段日记，保持原本的简短篇幅与真实语气，直接输出改好后的正文，不要加标题或解释：\n${text}` }
  ];
}

function buildParseMedicineMessages(payload) {
  const imageBase64 = (payload && payload.imageBase64) || '';
  const systemPrompt = '你是细心的药品信息提取助手。请严格只输出纯 JSON，不要输出任何 Markdown 代码块或多余文字。格式：{"name":"药品通用名或商品名","dosage":"每次几片/几粒及饭前饭后","note":"一句简短注意事项"}。看不清的字段留空字符串。';
  return [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: [
        { type: 'text', text: '请识别图片中药盒或药瓶上的药品名称、常规用法用量和一句关键注意事项，按要求输出 JSON。' },
        { type: 'image_url', image_url: { url: imageBase64 } }
      ]
    }
  ];
}

function buildAntifraudMessages(payload) {
  const text = String((payload && payload.text) || '').trim();
  const imageBase64 = (payload && payload.imageBase64) || '';
  const systemPrompt = [
    '你是一位经验丰富的反电信网络诈骗专家，专门帮退休长辈和基层群众快速辨别可疑短信、微信消息、保健品推销、虚假链接或陌生电话。',
    '请严格按以下格式输出（第一行必须是风险等级标签之一：【高风险】、【中风险】或【低风险】）：',
    '【高风险】或【中风险】或【低风险】',
    '【一句话判断】直接说明是否疑似诈骗、属于什么常见套路。',
    '【可疑疑点】按 1. 2. 3. 指出破绽或需要留心的地方。',
    '【应对建议】给出具体做法（如千万不点链接、不转钱、不透露验证码，建议直接拨打官方电话或找子女/社区核实，遇险拨打 96110 反诈专线）。',
    COMMON_STYLE_RULES
  ].join('\n');

  if (imageBase64) {
    return [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: text ? `请结合截图和我的描述判断有没有诈骗风险：${text}` : '请仔细看这张短信或聊天截图，帮我判断有没有诈骗风险并拆解疑点。' },
          { type: 'image_url', image_url: { url: imageBase64 } }
        ]
      }
    ];
  }

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `请帮我查一查下面这条消息/来电有没有诈骗风险：\n${text}` }
  ];
}

module.exports = {
  buildChatMessages,
  buildNoticeMessages,
  buildReaderMessages,
  buildPolicyMessages,
  buildDiaryPolishMessages,
  buildParseMedicineMessages,
  buildAntifraudMessages,
  sanitizeOutput
};
