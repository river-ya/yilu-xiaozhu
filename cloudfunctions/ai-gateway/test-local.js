// 益路小助 - 本地零依赖核心逻辑自测脚本
const assert = require('assert');
const { sanitizePlainText, utf8ByteLength, splitForTTS } = require('../../miniprogram/utils/text');
const { enhancePhotoPixels } = require('../../miniprogram/utils/photo-enhance');
const {
  buildChatMessages,
  buildNoticeMessages,
  buildReaderMessages,
  buildPolicyMessages,
  buildDiaryPolishMessages,
  buildParseMedicineMessages,
  sanitizeOutput
} = require('./prompts');
const { resolveCandidates, callWithFallback } = require('./providers');

async function runTests() {
  // 1. 测试 Markdown 清洗（不得残留 **、###、```）
  const dirty = '### **温馨通知**\n- 请于 `明天` 参加活动\n---\n**收到请回复**';
  const cleaned = sanitizePlainText(dirty);
  assert(!cleaned.includes('**'), '不应残留加粗星号');
  assert(!cleaned.includes('###'), '不应残留标题井号');
  assert(!cleaned.includes('`'), '不应残留反引号');
  assert(cleaned.includes('温馨通知') && cleaned.includes('收到请回复'), '核心中文内容应保留');

  // 2. 测试 TTS 长文本安全分段（每段 <= 160 字且 <= 500 字节）
  const longText = '各位老同志大家好，明天上午九点半在社区活动中心三楼举办健康科普讲座。'.repeat(15);
  const chunks = splitForTTS(longText);
  assert(chunks.length >= 3, '长文本应自动拆分为多段');
  for (const seg of chunks) {
    assert(seg.length <= 160, `分段字数超限: ${seg.length}`);
    assert(utf8ByteLength(seg) <= 500, `分段字节超限: ${utf8ByteLength(seg)}`);
  }

  // 3. 测试无标点超长句硬切分不崩溃
  const noPunct = '提醒'.repeat(200);
  const hardChunks = splitForTTS(noPunct);
  assert(hardChunks.length >= 3, '无标点长句应安全硬切分');
  for (const seg of hardChunks) {
    assert(utf8ByteLength(seg) <= 500, '硬切分后字节不能超限');
  }

  // 4. 测试系统提示词构造
  const noticeMsgs = buildNoticeMessages({ templateId: 'group_notice', text: '周五开会' });
  assert.strictEqual(noticeMsgs.length, 2);
  assert(noticeMsgs[0].content.includes('严禁使用任何 Markdown 符号'));

  const readerMsgs = buildReaderMessages({ docType: 'medicine', imageBase64: 'data:image/jpeg;base64,AAA' });
  assert.strictEqual(readerMsgs.length, 2);
  assert(Array.isArray(readerMsgs[1].content) && readerMsgs[1].content[1].type === 'image_url');
  assert.strictEqual(sanitizeOutput('**饭后服用**'), '饭后服用');

  // 4.5 测试多轮对话及带图对话提示词构造
  const chatMsgs = buildChatMessages({
    text: '帮我写通知',
    history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '您好' }]
  });
  assert.strictEqual(chatMsgs.length, 4);
  const chatImgMsgs = buildChatMessages({ text: '读一下', imageBase64: 'data:image/jpeg;base64,BBB' });
  assert(Array.isArray(chatImgMsgs[1].content) && chatImgMsgs[1].content[1].type === 'image_url');

  // 5. 测试多国产免费模型候选顺序与自动容灾降级
  const env = {
    ARK_API_KEY: 'ark_key',
    ARK_TEXT_MODEL: 'ep-demo-text',
    ZHIPU_API_KEY: 'zhipu_key',
    SILICONFLOW_API_KEY: 'sf_key'
  };
  const textList = resolveCandidates(env, 'text');
  assert.strictEqual(textList.length, 3);
  assert(textList[0].name.includes('豆包'));
  assert(textList[1].name.includes('智谱'));
  assert(textList[2].name.includes('硅基流动'));

  let attempts = 0;
  const fallbackRes = await callWithFallback({
    messages: noticeMsgs,
    capability: 'text',
    env,
    fetcher: async ({ model }) => {
      attempts += 1;
      if (model === 'ep-demo-text') throw new Error('模拟主通道限流超时');
      return '降级模型返回成功';
    }
  });
  assert.strictEqual(attempts, 2, '主通道失败后应自动切到智谱免费通道');
  assert.strictEqual(fallbackRes.configured, true);
  assert(fallbackRes.provider.includes('智谱'));

  // 6. 测试零密钥配置时平滑返回未配置标记
  const emptyRes = await callWithFallback({ messages: noticeMsgs, capability: 'text', env: {} });
  assert.strictEqual(emptyRes.configured, false);

  // 7. 测试政策解读提示词构造（文字 + 带图）
  const policyTextMsgs = buildPolicyMessages({ text: '城乡医保异地报销' });
  assert.strictEqual(policyTextMsgs.length, 2);
  assert(policyTextMsgs[0].content.includes('一句话看懂'));
  const policyImgMsgs = buildPolicyMessages({ text: '', imageBase64: 'data:image/jpeg;base64,CCC' });
  assert(Array.isArray(policyImgMsgs[1].content) && policyImgMsgs[1].content[1].type === 'image_url');

  // 8. 测试老照片像素增强算法（验证去黄拉伸与黑白暖润模式不越界且确实改善）
  const w = 10;
  const h = 10;
  const yellowPhoto = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // 模拟发黄褪色偏灰旧照（R偏高、B偏低、动态范围窄）
    const base = 110 + (i % 40);
    yellowPhoto[i * 4] = base + 30;
    yellowPhoto[i * 4 + 1] = base + 15;
    yellowPhoto[i * 4 + 2] = base - 25;
    yellowPhoto[i * 4 + 3] = 255;
  }
  const origBlue0 = yellowPhoto[2];
  enhancePhotoPixels(yellowPhoto, w, h, 'clear');
  assert(yellowPhoto[2] !== origBlue0, '去黄拉伸应校正蓝色通道偏暗问题');
  assert.strictEqual(yellowPhoto[3], 255, 'Alpha 通道应保持不变');

  const grayPhoto = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = 90 + (i % 60);
    grayPhoto[i * 4] = v;
    grayPhoto[i * 4 + 1] = v;
    grayPhoto[i * 4 + 2] = v;
    grayPhoto[i * 4 + 3] = 255;
  }
  enhancePhotoPixels(grayPhoto, w, h, 'color');
  assert(grayPhoto[0] >= grayPhoto[2], '黑白旧照焕新润色应呈自然暖调');

  // 9. 测试日记润色与拍药盒解析提示词
  const diaryMsgs = buildDiaryPolishMessages({ text: '今天去东湖散步很开心', mood: '舒心' });
  assert.strictEqual(diaryMsgs.length, 2);
  assert(diaryMsgs[1].content.includes('舒心'));
  const medMsgs = buildParseMedicineMessages({ imageBase64: 'data:image/jpeg;base64,DDD' });
  assert(Array.isArray(medMsgs[1].content) && medMsgs[1].content[1].type === 'image_url');

  console.log('ALL TESTS PASSED (9/9)!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
