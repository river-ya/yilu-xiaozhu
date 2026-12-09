// 益路小助 - 多国产免费大模型 OpenAI 兼容容灾适配器（零第三方 HTTP 依赖）
const https = require('https');
const { URL } = require('url');

/**
 * 发起 OpenAI 兼容 /chat/completions 请求
 */
function requestChatCompletion({ endpoint, apiKey, model, messages, timeoutMs = 25000 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(endpoint);
    const body = JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 900
    });

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body)
        }
      },
      (res) => {
        let chunks = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          chunks += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`HTTP ${res.statusCode}: ${chunks.slice(0, 200)}`));
          }
          try {
            const json = JSON.parse(chunks);
            const content =
              json &&
              json.choices &&
              json.choices[0] &&
              json.choices[0].message &&
              json.choices[0].message.content;
            if (!content) {
              return reject(new Error('模型未返回有效文本'));
            }
            resolve(typeof content === 'string' ? content : JSON.stringify(content));
          } catch (err) {
            reject(new Error(`解析模型响应失败: ${err.message}`));
          }
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('模型响应超时'));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/**
 * 按环境变量构建免费国产模型候选链
 * 文本优先级：火山方舟豆包 -> 智谱 GLM-4-Flash（长期免费） -> 硅基流动免费模型
 * 视觉优先级：火山方舟豆包视觉 -> 智谱 GLM-4V-Flash（长期免费）
 */
function resolveCandidates(env, capability = 'text') {
  const candidates = [];

  if (capability === 'vision') {
    if (env.ARK_API_KEY && env.ARK_VISION_MODEL) {
      candidates.push({
        name: '火山方舟·豆包视觉',
        endpoint: env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
        apiKey: env.ARK_API_KEY,
        model: env.ARK_VISION_MODEL
      });
    }
    if (env.ZHIPU_API_KEY) {
      candidates.push({
        name: '智谱 GLM-4V-Flash（免费）',
        endpoint: env.ZHIPU_BASE_URL || 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
        apiKey: env.ZHIPU_API_KEY,
        model: env.ZHIPU_VISION_MODEL || 'glm-4v-flash'
      });
    }
    return candidates;
  }

  if (env.ARK_API_KEY && env.ARK_TEXT_MODEL) {
    candidates.push({
      name: '火山方舟·豆包',
      endpoint: env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
      apiKey: env.ARK_API_KEY,
      model: env.ARK_TEXT_MODEL
    });
  }
  if (env.ZHIPU_API_KEY) {
    candidates.push({
      name: '智谱 GLM-4-Flash（免费）',
      endpoint: env.ZHIPU_BASE_URL || 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      apiKey: env.ZHIPU_API_KEY,
      model: env.ZHIPU_TEXT_MODEL || 'glm-4-flash'
    });
  }
  if (env.SILICONFLOW_API_KEY) {
    candidates.push({
      name: '硅基流动免费模型',
      endpoint: env.SILICONFLOW_BASE_URL || 'https://api.siliconflow.cn/v1/chat/completions',
      apiKey: env.SILICONFLOW_API_KEY,
      model: env.SILICONFLOW_TEXT_MODEL || 'Qwen/Qwen2.5-7B-Instruct'
    });
  }

  return candidates;
}

/**
 * 依次尝试候选模型，前一个超时/报错/限额自动切下一个免费模型
 */
async function callWithFallback({ messages, capability = 'text', env = process.env, fetcher = requestChatCompletion }) {
  const candidates = resolveCandidates(env, capability);
  if (!candidates.length) {
    return { configured: false, provider: '未配置密钥', text: '' };
  }

  const errors = [];
  for (const item of candidates) {
    try {
      const text = await fetcher({
        endpoint: item.endpoint,
        apiKey: item.apiKey,
        model: item.model,
        messages
      });
      return { configured: true, provider: item.name, text };
    } catch (err) {
      errors.push(`${item.name}: ${err.message}`);
    }
  }

  throw new Error(`所有免费模型通道暂时繁忙（${errors.join('；')}）`);
}

/**
 * 零依赖 multipart/form-data 调用智谱 GLM-ASR 语音转文字（个人主体小程序 100% 可用）
 */
function transcribeAudioWithZhipu({ audioBuffer, filename = 'voice.mp3', mimeType = 'audio/mpeg', env = process.env, timeoutMs = 20000 }) {
  const apiKey = env.ZHIPU_API_KEY;
  if (!apiKey) {
    return Promise.resolve({ configured: false, text: '' });
  }
  const endpoint = env.ZHIPU_ASR_URL || 'https://open.bigmodel.cn/api/paas/v4/audio/transcriptions';
  const model = env.ZHIPU_ASR_MODEL || 'glm-asr-2512';
  const boundary = `----YiluASR${Date.now()}`;

  const partModel = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n${model}\r\n`,
    'utf8'
  );
  const partStream = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="stream"\r\n\r\nfalse\r\n`,
    'utf8'
  );
  const partFileHead = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const partEnd = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const payload = Buffer.concat([partModel, partStream, partFileHead, audioBuffer, partEnd]);

  return new Promise((resolve, reject) => {
    const parsed = new URL(endpoint);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': payload.length
        }
      },
      (res) => {
        let chunks = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { chunks += c; });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`ASR HTTP ${res.statusCode}: ${chunks.slice(0, 200)}`));
          }
          try {
            const json = JSON.parse(chunks);
            const text = String((json && json.text) || '').trim();
            resolve({ configured: true, provider: '智谱 GLM-ASR', text });
          } catch (err) {
            reject(new Error(`解析语音识别结果失败: ${err.message}`));
          }
        });
      }
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error('语音识别超时')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

module.exports = {
  requestChatCompletion,
  resolveCandidates,
  callWithFallback,
  transcribeAudioWithZhipu
};
