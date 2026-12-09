// 益路小助 - 文本清洗与语音朗读安全分段工具

/**
 * 彻底清洗大模型可能残留的 Markdown 符号，输出干净纯文本
 */
function sanitizePlainText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, ''))
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*---+\s*$/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 计算字符串 UTF-8 字节长度（不依赖 Buffer，兼容微信小程序与 Node）
 */
function utf8ByteLength(str) {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * 将长文本按句号/换行切分为满足微信同声传译 TTS 上限的安全片段
 * 微信 WechatSI 单次限制 1000 字节，这里保守限制 <= 180 字且 <= 540 字节，朗读更自然
 */
function splitForTTS(text, maxChars = 160, maxBytes = 500) {
  const clean = sanitizePlainText(text).replace(/•\s*/g, '');
  if (!clean) return [];

  // 兼容老年用户旧款 iOS 手机：不使用正则后行断言 (?<=...)，改用通用匹配切分句子
  const sentences = (clean.match(/[^。！？；\n]+[。！？；\n]?/g) || [])
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';

  const pushHardSplit = (longStr) => {
    let buf = '';
    for (const ch of longStr) {
      if (buf.length + 1 > maxChars || utf8ByteLength(buf + ch) > maxBytes) {
        if (buf) chunks.push(buf);
        buf = ch;
      } else {
        buf += ch;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const s of sentences) {
    if (s.length > maxChars || utf8ByteLength(s) > maxBytes) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushHardSplit(s);
      continue;
    }
    const candidate = current ? `${current} ${s}` : s;
    if (candidate.length <= maxChars && utf8ByteLength(candidate) <= maxBytes) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

module.exports = {
  sanitizePlainText,
  utf8ByteLength,
  splitForTTS
};
