// 動圖編碼（offscreen document，擴充自己的頁面，不佔用 YouTube 頁面的效能）
//   格式：gif（gifenc）／apng／webp（瀏覽器內建 PNG / WebP 編碼＋offscreen/anim.js 組裝成動畫）
//   start  → 建立編碼工作
//   frame  → 擷取幀（JPEG 或無損 PNG 的 dataURL）解碼後處理（content 端逐幀等待回應，自然形成背壓）
//     GIF：量化 256 色、寫入一幀
//            調色盤 fixed（預設）：用第一幀算出全域調色盤，之後各幀共用，避免漸層背景每幀換色而閃爍
//                   並做靜態區域穩定：像素與上次定色時的來源顏色相差 < STABLE_T 時沿用上一幀的色號，
//                   消除影片壓縮雜訊在漸層上造成的顏色跳動
//                   global：錄製中先保存各幀並抽樣像素，停止後用「全片」抽樣算調色盤再寫入（換場景時顏色較準），
//                   同樣做靜態區域穩定；輸出較慢
//                   frame：每幀各自量化（色彩較準，但背景可能閃爍）
//     APNG / WebP：全彩，只存與上一幀不同的矩形範圍；畫面完全沒變時併入上一幀的顯示時間
//   finish → 輸出 Blob，回傳 blob URL 給 background 下載
//   revoke → 下載完成後釋放 blob URL
const { GIFEncoder, quantize, applyPalette } = globalThis.gifenc;
const sessions = new Map();   // id → session
const STABLE_T = 10;          // 靜態區域穩定門檻（RGB 各通道差的最大值）
const SAMPLE_PER_FRAME = 20000;      // 全片調色盤：每幀抽樣像素數
const SAMPLE_MAX = 4000000;          // 全片調色盤：抽樣總數上限
const urls = new Map();       // id → blob URL

const FORMAT = {
  gif: { ext: 'gif', mime: 'image/gif' },
  apng: { ext: 'png', mime: 'image/png' },     // APNG 副檔名沿用 .png（瀏覽器會播放動畫）
  webp: { ext: 'webp', mime: 'image/webp' }
};

async function toBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

// 解碼並畫到工作畫布，回傳 RGBA
async function readRgba(s, blob) {
  const bmp = await createImageBitmap(blob);
  s.ctx.drawImage(bmp, 0, 0, s.w, s.h);
  bmp.close();
  return s.ctx.getImageData(0, 0, s.w, s.h).data;
}

// Firefox 版沒有 offscreen document：本檔直接載入背景事件頁，由 background.js 呼叫 YTEOffscreen.handle
globalThis.YTEOffscreen = { handle: (msg) => handle(msg) };

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'yte-offscreen') return;
  handle(msg).then(sendResponse, (err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
  return true;
});

// GIF：以共用調色盤寫入一幀（含靜態區域穩定）
function writeStable(s, rgba, delay) {
  const first = !s.prevIndex;
  const index = applyPalette(rgba, s.palette);
  if (first) {
    s.anchor = new Uint8ClampedArray(rgba);
  } else {
    const prev = s.prevIndex, a = s.anchor;
    for (let p = 0, i = 0; p < index.length; p++, i += 4) {
      if (Math.abs(rgba[i] - a[i]) < STABLE_T && Math.abs(rgba[i + 1] - a[i + 1]) < STABLE_T &&
          Math.abs(rgba[i + 2] - a[i + 2]) < STABLE_T) {
        index[p] = prev[p];                       // 幾乎沒變：沿用上一幀顏色
      } else {
        a[i] = rgba[i]; a[i + 1] = rgba[i + 1]; a[i + 2] = rgba[i + 2];   // 有變化：重新定色
      }
    }
  }
  s.prevIndex = index;
  // 第一幀帶 palette 會寫成全域色表；之後不帶 palette 即沿用全域色表
  s.enc.writeFrame(index, s.w, s.h, first ? { palette: s.palette, delay, repeat: 0 } : { delay });
}

// 全片調色盤：抽樣像素（固定間隔取樣）
function sampleFrame(s, rgba) {
  const total = rgba.length / 4;
  const step = Math.max(1, Math.floor(total / SAMPLE_PER_FRAME));
  const n = Math.floor(total / step);
  const out = new Uint8Array(n * 4);
  for (let k = 0, p = 0; k < n; k++, p += step * 4) {
    out[k * 4] = rgba[p]; out[k * 4 + 1] = rgba[p + 1]; out[k * 4 + 2] = rgba[p + 2]; out[k * 4 + 3] = 255;
  }
  s.samples.push(out);
}

function mergedSamples(s) {
  let len = 0;
  for (const a of s.samples) len += a.length;
  const all = new Uint8Array(len);
  let o = 0;
  for (const a of s.samples) { all.set(a, o); o += a.length; }
  const px = len / 4;
  if (px <= SAMPLE_MAX) return all;
  const step = Math.ceil(px / SAMPLE_MAX);      // 超過上限時再均勻抽樣
  const out = new Uint8Array(Math.floor(px / step) * 4);
  for (let k = 0, p = 0; k * 4 < out.length; k++, p += step * 4) out.set(all.subarray(p, p + 4), k * 4);
  return out;
}

// APNG / WebP：差異矩形 → 單張編碼 → 存起來，finish 時組裝
async function addAnimFrame(s, rgba, delay) {
  let r;
  if (!s.ref) {
    r = { x: 0, y: 0, w: s.w, h: s.h };
    s.ref = new Uint8ClampedArray(rgba);
  } else {
    r = YTEAnim.diffRect(rgba, s.ref, s.w, s.h, s.threshold);
    if (!r) {                           // 完全沒變：延長上一幀
      s.anim[s.anim.length - 1].delay += delay;
      return;
    }
    if (s.format === 'webp') {          // WebP 位移必須是偶數
      if (r.x & 1) { r.x--; r.w++; }
      if (r.y & 1) { r.y--; r.h++; }
    }
    YTEAnim.copyRect(rgba, s.ref, s.w, r);
  }
  const crop = new OffscreenCanvas(r.w, r.h);
  crop.getContext('2d').putImageData(new ImageData(rgba, s.w, s.h), -r.x, -r.y, r.x, r.y, r.w, r.h);
  const blob = s.format === 'webp'
    ? await crop.convertToBlob({ type: 'image/webp', quality: s.webpQuality })
    : await crop.convertToBlob({ type: 'image/png' });
  // 不支援的格式瀏覽器會改輸出 PNG，組裝出的 WebP 會損毀，直接報錯
  if (s.format === 'webp' && blob.type !== 'image/webp') throw new Error('此瀏覽器不支援 WebP 編碼，請改用 GIF 或 APNG');
  s.anim.push({ x: r.x, y: r.y, w: r.w, h: r.h, delay, data: new Uint8Array(await blob.arrayBuffer()) });
}

async function handle(msg) {
  const { id } = msg;
  switch (msg.cmd) {
    case 'start': {
      const canvas = new OffscreenCanvas(msg.w, msg.h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const format = FORMAT[msg.format] ? msg.format : 'gif';
      const paletteMode = ['fixed', 'global', 'frame'].includes(msg.paletteMode) ? msg.paletteMode : 'fixed';
      const q = Number(msg.webpQuality);
      sessions.set(id, {
        format, w: msg.w, h: msg.h, canvas, ctx, frames: 0,
        // GIF
        enc: format === 'gif' ? GIFEncoder() : null, paletteMode, palette: null,
        prevIndex: null,   // 上一幀輸出的色號
        anchor: null,      // 每個像素上次「定色」時的來源 RGBA
        stored: [],        // global：保存的原始幀 { blob, delay }
        samples: [],       // global：抽樣像素
        // APNG / WebP
        anim: [], ref: null,
        webpQuality: q > 0 && q <= 1 ? q : 0.9,
        // 無損擷取時任何差異都算變動；JPEG 擷取時忽略壓縮雜訊
        threshold: msg.lossless ? 0 : STABLE_T
      });
      return { ok: true };
    }
    case 'frame': {
      const s = sessions.get(id);
      if (!s) return { ok: false, error: 'no session' };
      const blob = await toBlob(msg.dataUrl);
      const delay = Math.max(20, Math.round(msg.delay));
      if (s.format !== 'gif') {
        await addAnimFrame(s, await readRgba(s, blob), delay);
      } else if (s.paletteMode === 'global') {
        sampleFrame(s, await readRgba(s, blob));
        s.stored.push({ blob, delay });
      } else if (s.paletteMode === 'fixed') {
        const rgba = await readRgba(s, blob);
        if (!s.palette) s.palette = quantize(rgba, 256);
        writeStable(s, rgba, delay);
      } else {
        const rgba = await readRgba(s, blob);
        const palette = quantize(rgba, 256);
        const index = applyPalette(rgba, palette);
        // delay 單位 ms；第一幀 repeat:0 = 無限循環
        s.enc.writeFrame(index, s.w, s.h, { palette, delay, repeat: 0 });
      }
      s.frames++;
      return { ok: true, frames: s.frames };
    }
    case 'finish': {
      const s = sessions.get(id);
      if (!s) return { ok: false, error: 'no session' };
      sessions.delete(id);
      if (!s.frames) return { ok: false, error: '沒有錄到任何畫面' };
      let bytes;
      if (s.format === 'apng') bytes = YTEAnim.buildApng(s.w, s.h, s.anim);
      else if (s.format === 'webp') bytes = YTEAnim.buildWebp(s.w, s.h, s.anim);
      else {
        if (s.paletteMode === 'global') {
          s.palette = quantize(mergedSamples(s), 256);
          s.samples = null;
          for (const f of s.stored) writeStable(s, await readRgba(s, f.blob), f.delay);
          s.stored = null;
        }
        s.enc.finish();
        bytes = s.enc.bytes();
      }
      const fmt = FORMAT[s.format];
      const blob = new Blob([bytes], { type: fmt.mime });
      const url = URL.createObjectURL(blob);
      urls.set(id, url);
      return { ok: true, url, bytes: blob.size, frames: s.frames, ext: fmt.ext };
    }
    case 'cancel': {
      sessions.delete(id);
      return { ok: true };
    }
    case 'revoke': {
      const url = urls.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.delete(id);
      return { ok: true, idle: sessions.size === 0 && urls.size === 0 };
    }
  }
  return { ok: false, error: 'unknown cmd' };
}
