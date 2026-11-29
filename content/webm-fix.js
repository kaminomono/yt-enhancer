// WebM 補上影片長度（不重新編碼）
//   MediaRecorder 錄出的 WebM 沒有長度資訊（Firefox 寫入 Duration = 0，Chromium 完全沒有 Duration），
//   播放器顯示不出總長度、無法拖曳進度條；存檔前把實際長度寫進 Segment › Info › Duration
//   只改檔頭（前 64 KB 內），其餘資料原樣接上
YTE.webmfix = (() => {
  const ID = { EBML: 0x1A45DFA3, SEGMENT: 0x18538067, INFO: 0x1549A966, CLUSTER: 0x1F43B675, SCALE: 0x2AD7B1, DURATION: 0x4489 };
  const HEAD = 65536;

  // 讀 EBML ID（保留長度標記位元）
  function readId(b, p) {
    const f = b[p];
    let len = 1;
    while (len <= 4 && !(f & (0x80 >> (len - 1)))) len++;
    if (len > 4 || p + len > b.length) return null;
    let v = 0;
    for (let i = 0; i < len; i++) v = v * 256 + b[p + i];
    return { v, len };
  }

  // 讀元素大小（去掉長度標記；全 1 = 未知大小）
  function readSize(b, p) {
    const f = b[p];
    let len = 1;
    while (len <= 8 && !(f & (0x80 >> (len - 1)))) len++;
    if (len > 8 || p + len > b.length) return null;
    let v = f & (0xFF >> len);
    let ones = v === (0xFF >> len);
    for (let i = 1; i < len; i++) { v = v * 256 + b[p + i]; if (b[p + i] !== 0xFF) ones = false; }
    return { v, len, unknown: ones };
  }

  // 8 位元組的大小欄位
  function size8(n) {
    const out = new Uint8Array(8);
    out[0] = 0x01;
    for (let i = 7; i >= 1; i--) { out[i] = n % 256; n = Math.floor(n / 256); }
    return out;
  }

  // 回傳新的 Blob；格式不認得時回傳 null（呼叫端改存原檔）
  async function setDuration(blob, ms) {
    if (!(ms > 0)) return null;
    const b = new Uint8Array(await blob.slice(0, HEAD).arrayBuffer());
    let p = 0;
    const ebml = readId(b, p);
    if (!ebml || ebml.v !== ID.EBML) return null;
    const es = readSize(b, p + ebml.len);
    p += ebml.len + es.len + es.v;

    const seg = readId(b, p);
    if (!seg || seg.v !== ID.SEGMENT) return null;
    const ss = readSize(b, p + seg.len);
    p += seg.len + ss.len;

    // Segment 內，第一個 Cluster 之前找 Info
    while (p < b.length) {
      const id = readId(b, p);
      if (!id || id.v === ID.CLUSTER) return null;
      const sz = readSize(b, p + id.len);
      if (!sz || sz.unknown) return null;
      const dataAt = p + id.len + sz.len;
      if (id.v !== ID.INFO) { p = dataAt + sz.v; continue; }
      if (dataAt + sz.v > b.length) return null;

      // Info 內：讀 TimecodeScale（預設 1 ms），找既有的 Duration
      let scale = 1000000, dur = null;
      for (let q = dataAt; q < dataAt + sz.v;) {
        const cid = readId(b, q);
        const cs = cid && readSize(b, q + cid.len);
        if (!cs) return null;
        const cd = q + cid.len + cs.len;
        if (cid.v === ID.SCALE) { scale = 0; for (let i = 0; i < cs.v; i++) scale = scale * 256 + b[cd + i]; }
        if (cid.v === ID.DURATION) dur = { at: cd, size: cs.v };
        q = cd + cs.v;
      }
      const value = (ms * 1e6) / (scale || 1000000);   // 以 TimecodeScale 為單位

      if (dur && (dur.size === 8 || dur.size === 4)) {   // 已有欄位：原地改寫
        const out = b.slice();
        const dv = new DataView(out.buffer, dur.at, dur.size);
        if (dur.size === 8) dv.setFloat64(0, value); else dv.setFloat32(0, value);
        return new Blob([out, blob.slice(b.length)], { type: blob.type });
      }
      if (dur) return null;

      // 沒有 Duration：插在 Info 內容最前面，Info 大小改用 8 位元組欄位重寫
      const el = new Uint8Array(11);
      el.set([0x44, 0x89, 0x88]);
      new DataView(el.buffer, 3, 8).setFloat64(0, value);
      const infoId = b.subarray(p, p + id.len);
      return new Blob([
        b.subarray(0, p), infoId, size8(sz.v + el.length), el, b.subarray(dataAt),
        blob.slice(b.length)
      ], { type: blob.type });
    }
    return null;
  }

  return { setDuration };
})();
