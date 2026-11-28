// 動態 PNG（APNG）／動態 WebP 組裝（offscreen document 使用）
//   每幀先用瀏覽器內建編碼器（OffscreenCanvas.convertToBlob）壓成單張 PNG / WebP，
//   再把各幀的影像資料搬進動畫容器，不需要額外的編碼函式庫
//   差異區域：只存與上一幀不同的矩形範圍（畫面靜止的部分不重存），大幅縮小檔案
//     APNG：fcTL dispose_op = NONE、blend_op = SOURCE（覆蓋矩形範圍）
//     WebP：ANMF disposal = none、blending = 不混合；位移必須是偶數
var YTEAnim = (() => {
  // ===== 共用 =====
  const te = new TextEncoder();
  const ascii = (s) => te.encode(s);

  function concat(parts) {
    let len = 0;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // 與上一幀比較，回傳變動矩形 { x, y, w, h }；完全相同回傳 null
  //   threshold：RGB 各通道差都 <= threshold 視為沒變（JPEG 擷取的壓縮雜訊不算變動）
  function diffRect(cur, ref, W, H, threshold) {
    let minX = W, minY = H, maxX = -1, maxY = -1;
    for (let y = 0; y < H; y++) {
      let row = y * W * 4;
      for (let x = 0; x < W; x++, row += 4) {
        if (Math.abs(cur[row] - ref[row]) > threshold ||
            Math.abs(cur[row + 1] - ref[row + 1]) > threshold ||
            Math.abs(cur[row + 2] - ref[row + 2]) > threshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  // 把 cur 的矩形範圍複製到 ref（ref = 目前動畫畫面上顯示的內容）
  function copyRect(cur, ref, W, r) {
    for (let y = r.y; y < r.y + r.h; y++) {
      const s = (y * W + r.x) * 4;
      ref.set(cur.subarray(s, s + r.w * 4), s);
    }
  }

  // ===== PNG =====
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function pngChunk(type, data) {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(ascii(type), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  }

  // 單張 PNG → { ihdr, idat（所有 IDAT 內容串接） }
  function parsePng(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let o = 8, ihdr = null;
    const idat = [];
    while (o + 8 <= u8.length) {
      const len = dv.getUint32(o);
      const type = String.fromCharCode(u8[o + 4], u8[o + 5], u8[o + 6], u8[o + 7]);
      const data = u8.subarray(o + 8, o + 8 + len);
      if (type === 'IHDR') ihdr = data;
      else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      o += 12 + len;
    }
    if (!ihdr || !idat.length) throw new Error('PNG 格式錯誤');
    return { ihdr, idat: concat(idat) };
  }

  // frames: [{ x, y, w, h, delay, data（單張 PNG bytes） }]，第一幀必須是完整畫面
  function buildApng(W, H, frames) {
    const first = parsePng(frames[0].data);
    const ihdr = new Uint8Array(first.ihdr);
    new DataView(ihdr.buffer).setUint32(0, W);
    new DataView(ihdr.buffer).setUint32(4, H);
    const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr)];
    const actl = new Uint8Array(8);
    new DataView(actl.buffer).setUint32(0, frames.length);   // num_frames；num_plays 0 = 無限循環
    parts.push(pngChunk('acTL', actl));
    let seq = 0;
    frames.forEach((f, i) => {
      const fctl = new Uint8Array(26);
      const dv = new DataView(fctl.buffer);
      dv.setUint32(0, seq++);
      dv.setUint32(4, f.w);
      dv.setUint32(8, f.h);
      dv.setUint32(12, f.x);
      dv.setUint32(16, f.y);
      dv.setUint16(20, Math.min(65535, Math.max(1, Math.round(f.delay))));   // delay_num（ms）
      dv.setUint16(22, 1000);                                               // delay_den
      fctl[24] = 0;   // dispose_op NONE
      fctl[25] = 0;   // blend_op SOURCE
      parts.push(pngChunk('fcTL', fctl));
      const idat = i === 0 ? first.idat : parsePng(f.data).idat;
      if (i === 0) {
        parts.push(pngChunk('IDAT', idat));
      } else {
        const fd = new Uint8Array(4 + idat.length);
        new DataView(fd.buffer).setUint32(0, seq++);
        fd.set(idat, 4);
        parts.push(pngChunk('fdAT', fd));
      }
    });
    parts.push(pngChunk('IEND', new Uint8Array(0)));
    return concat(parts);
  }

  // ===== WebP =====
  const put24 = (u8, o, v) => { u8[o] = v & 0xff; u8[o + 1] = (v >> 8) & 0xff; u8[o + 2] = (v >> 16) & 0xff; };

  function riffChunk(type, data) {
    const pad = data.length & 1;
    const out = new Uint8Array(8 + data.length + pad);
    out.set(ascii(type), 0);
    new DataView(out.buffer).setUint32(4, data.length, true);
    out.set(data, 8);
    return out;
  }

  // 單張 WebP → 影像資料區塊（ALPH＋VP8 或 VP8L，含區塊標頭），略過 VP8X / ICCP / EXIF / XMP
  function webpImageChunks(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const keep = [];
    let o = 12;
    while (o + 8 <= u8.length) {
      const type = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
      const len = dv.getUint32(o + 4, true);
      const end = o + 8 + len + (len & 1);
      if (type === 'ALPH' || type === 'VP8 ' || type === 'VP8L') keep.push(u8.subarray(o, end));
      o = end;
    }
    if (!keep.length) throw new Error('WebP 格式錯誤');
    return concat(keep);
  }

  // frames: [{ x, y, w, h, delay, data（單張 WebP bytes） }]；x、y 需為偶數
  function buildWebp(W, H, frames) {
    const vp8x = new Uint8Array(10);
    vp8x[0] = 0x02;               // Animation
    put24(vp8x, 4, W - 1);
    put24(vp8x, 7, H - 1);
    const anim = new Uint8Array(6);   // 背景色 0、循環次數 0 = 無限
    const parts = [riffChunk('VP8X', vp8x), riffChunk('ANIM', anim)];
    for (const f of frames) {
      const img = webpImageChunks(f.data);
      const head = new Uint8Array(16);
      put24(head, 0, f.x / 2);
      put24(head, 3, f.y / 2);
      put24(head, 6, f.w - 1);
      put24(head, 9, f.h - 1);
      put24(head, 12, Math.min(0xffffff, Math.max(1, Math.round(f.delay))));
      head[15] = 0x02;            // blending：不混合（直接覆蓋）；disposal：none
      parts.push(riffChunk('ANMF', concat([head, img])));
    }
    const body = concat(parts);
    const out = new Uint8Array(12 + body.length);
    out.set(ascii('RIFF'), 0);
    new DataView(out.buffer).setUint32(4, 4 + body.length, true);
    out.set(ascii('WEBP'), 8);
    out.set(body, 12);
    return out;
  }

  return { diffRect, copyRect, buildApng, buildWebp, parsePng, webpImageChunks, crc32 };
})();
