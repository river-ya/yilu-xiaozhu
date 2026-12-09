// 益路小助 - 老照片本地去黄、色阶修复与锐化增强引擎（纯像素处理，保护隐私且零费用）

function clamp(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * 计算单个通道的 1% ~ 99% 分位值（用于自动去除发黄褪色与灰雾）
 */
function percentileRange(hist, total) {
  const lowTarget = total * 0.015;
  const highTarget = total * 0.985;
  let acc = 0;
  let low = 0;
  let high = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowTarget) {
      low = i;
      break;
    }
  }
  acc = 0;
  for (let i = 255; i >= 0; i--) {
    acc += hist[i];
    if (acc >= total - highTarget) {
      high = i;
      break;
    }
  }
  if (high - low < 20) {
    low = 0;
    high = 255;
  }
  return { low, high };
}

/**
 * 核心像素增强算法（兼容微信小程序 Canvas 2D ImageData 与 Node 单测）
 * @param {Uint8ClampedArray} data RGBA 像素数组
 * @param {number} width 宽度
 * @param {number} height 高度
 * @param {'clear'|'color'} mode clear=清晰去黄, color=焕新润色
 */
function enhancePhotoPixels(data, width, height, mode = 'clear') {
  const total = width * height;
  if (!total || data.length < total * 4) return data;

  // 1. 统计 RGB 直方图与平均色彩（判断是否偏黄或接近黑白）
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  let chromaSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    histR[r]++;
    histG[g]++;
    histB[b]++;
    chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
  }

  const avgChroma = chromaSum / total;
  const isNearGray = avgChroma < 14;

  const rRange = percentileRange(histR, total);
  const gRange = percentileRange(histG, total);
  const bRange = percentileRange(histB, total);

  // 2. 分通道自动白平衡 + 褪色色阶拉伸（有效去黄、提亮、恢复层次）
  const base = new Uint8ClampedArray(data.length);
  const satBoost = mode === 'color' ? 1.28 : 1.08;
  const gamma = mode === 'color' ? 0.94 : 0.96;

  for (let i = 0; i < data.length; i += 4) {
    let r = ((data[i] - rRange.low) * 255) / (rRange.high - rRange.low);
    let g = ((data[i + 1] - gRange.low) * 255) / (gRange.high - gRange.low);
    let b = ((data[i + 2] - bRange.low) * 255) / (bRange.high - bRange.low);

    // 温和保留原图 18% 氛围，避免过度拉爆
    r = r * 0.82 + data[i] * 0.18;
    g = g * 0.82 + data[i + 1] * 0.18;
    b = b * 0.82 + data[i + 2] * 0.18;

    // 柔和提亮暗部（Gamma 曲线）
    r = Math.pow(clamp(r) / 255, gamma) * 255;
    g = Math.pow(clamp(g) / 255, gamma) * 255;
    b = Math.pow(clamp(b) / 255, gamma) * 255;

    if (mode === 'color' && isNearGray) {
      // 黑白旧照：柔和自然暖润着色（高光通透、中调温润、暗部沉稳）
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const midWeight = Math.sin((lum / 255) * Math.PI);
      r = lum + 18 * midWeight;
      g = lum + 6 * midWeight;
      b = lum - 10 * midWeight;
    } else {
      // 彩色旧照：温和饱和度增强，恢复褪色活力
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = lum + (r - lum) * satBoost;
      g = lum + (g - lum) * satBoost;
      b = lum + (b - lum) * satBoost;
    }

    base[i] = clamp(r);
    base[i + 1] = clamp(g);
    base[i + 2] = clamp(b);
    base[i + 3] = data[i + 3];
  }

  // 3. 轻度 3x3 Unsharp Mask 锐化（让模糊人像五官和轮廓变清晰，不产生生硬噪点）
  const amount = mode === 'clear' ? 0.55 : 0.48;
  const out = new Uint8ClampedArray(base);
  const rowStride = width * 4;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * rowStride + x * 4;
      for (let c = 0; c < 3; c++) {
        const center = base[idx + c];
        const blur =
          (base[idx - rowStride + c] +
            base[idx + rowStride + c] +
            base[idx - 4 + c] +
            base[idx + 4 + c] +
            center * 4) /
          8;
        const diff = center - blur;
        // 阈值过滤微弱噪点，只锐化清晰边缘
        if (Math.abs(diff) > 3) {
          out[idx + c] = clamp(center + diff * amount);
        }
      }
    }
  }

  data.set(out);
  return data;
}

module.exports = {
  enhancePhotoPixels
};
