// MP4 重新封裝：把 MediaRecorder 錄出的「分段式 MP4」（fragmented：moov 之後接多組 moof＋mdat）
// 轉成一般 MP4（moov 在前，faststart），不重新編碼
//   - 讀每個 moof 的 tfhd / tfdt / trun 取得每個樣本的位置、大小、時長、關鍵幀、CTS 偏移
//   - 重建各軌的 stts / stsz / stsc / stco(co64) / stss / ctts，填入 mvhd / tkhd / mdhd 時長，移除 mvex
//   - 填入音訊 esds 與影像 btrt 的位元率（Chrome 寫的是 0，播放器會顯示 0 kbps）
//   - 影音資料不複製：直接用原 Blob 的 slice 組成新 Blob（記憶體只多出標頭）
//   不是分段式 MP4（沒有 moof）時回傳 null，呼叫端沿用原檔
YTE.mp4fix = (() => {
  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf', 'edts', 'mvex', 'moof', 'traf']);

  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u64 = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
  const i32 = (b, o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
  const type4 = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

  // ===== 讀取 =====
  // 解析位元組陣列中的 box 樹（只展開容器 box）
  function parseBoxes(b, start, end) {
    const out = [];
    let o = start;
    while (o + 8 <= end) {
      let size = u32(b, o), hdr = 8;
      const type = type4(b, o + 4);
      if (size === 1) { size = u64(b, o + 8); hdr = 16; } else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) break;
      const box = { type, data: b.subarray(o + hdr, o + size) };
      if (CONTAINERS.has(type)) box.children = parseBoxes(b, o + hdr, o + size);
      out.push(box);
      o += size;
    }
    return out;
  }
  const child = (box, type) => box.children && box.children.find((c) => c.type === type);
  const children = (box, type) => (box.children || []).filter((c) => c.type === type);

  // 掃描 Blob 最上層 box（只讀標頭），回傳 [{ type, start, size, hdr }]
  async function scanTop(blob) {
    const list = [];
    let o = 0;
    while (o + 8 <= blob.size) {
      const h = new Uint8Array(await blob.slice(o, o + 16).arrayBuffer());
      let size = u32(h, 0), hdr = 8;
      const type = type4(h, 4);
      if (size === 1) { size = u64(h, 8); hdr = 16; } else if (size === 0) size = blob.size - o;
      if (size < hdr || o + size > blob.size) break;   // 尾端不完整就停
      list.push({ type, start: o, size, hdr });
      o += size;
    }
    return list;
  }

  // ===== 寫出 =====
  function box(type, payload) {
    const size = 8 + payload.length;
    const out = new Uint8Array(size);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, size);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    return out;
  }
  function concat(parts) {
    let len = 0;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  // 序列化 box 樹（容器重新計算大小；葉節點沿用 data）
  function serialize(b) {
    if (b.children) return box(b.type, concat(b.children.map(serialize)));
    return box(b.type, b.data);
  }
  // FullBox：version / flags ＋ 32 位元整數陣列
  function fullBox(type, version, flags, words) {
    const p = new Uint8Array(4 + words.length * 4);
    const dv = new DataView(p.buffer);
    dv.setUint32(0, (version << 24) | flags);
    words.forEach((w, i) => dv.setUint32(4 + i * 4, w >>> 0));
    return { type, data: p };
  }

  // ===== 主流程 =====
  async function defragment(blob) {
    const top = await scanTop(blob);
    const ftyp = top.find((t) => t.type === 'ftyp');
    const moovT = top.find((t) => t.type === 'moov');
    if (!moovT || !top.some((t) => t.type === 'moof')) return null;

    const moovBytes = new Uint8Array(await blob.slice(moovT.start, moovT.start + moovT.size).arrayBuffer());
    const moov = parseBoxes(moovBytes, 0, moovBytes.length)[0];

    // trex 預設值
    const trex = {};
    for (const t of children(child(moov, 'mvex') || {}, 'trex')) {
      const d = t.data;
      trex[u32(d, 4)] = { sdi: u32(d, 8), dur: u32(d, 12), size: u32(d, 16), flags: u32(d, 20) };
    }

    // 各軌樣本 & 分塊（每個 trun 一塊）
    const tracks = {};   // id → { samples: [{size, dur, sync, cto}], chunks: [{srcStart, srcEnd, count}], firstDts }
    const order = [];    // 依原檔順序的分塊 { id, srcStart, srcEnd }
    for (const t of top) {
      if (t.type !== 'moof') continue;
      const mb = new Uint8Array(await blob.slice(t.start, t.start + t.size).arrayBuffer());
      const moof = parseBoxes(mb, 0, mb.length)[0];
      let prevEnd = t.start;   // 沒有 base 時接續上一個 traf 的資料結尾
      for (const traf of children(moof, 'traf')) {
        const hd = child(traf, 'tfhd').data;
        const fl = u32(hd, 0) & 0xffffff;
        const id = u32(hd, 4);
        let p = 8, base;
        if (fl & 0x1) { base = u64(hd, p); p += 8; }
        if (fl & 0x2) p += 4;
        const def = Object.assign({}, trex[id] || { dur: 0, size: 0, flags: 0 });
        if (fl & 0x8) { def.dur = u32(hd, p); p += 4; }
        if (fl & 0x10) { def.size = u32(hd, p); p += 4; }
        if (fl & 0x20) { def.flags = u32(hd, p); p += 4; }
        if (base === undefined) base = (fl & 0x020000) ? t.start : prevEnd;

        const tk = tracks[id] || (tracks[id] = { samples: [], chunks: [], firstDts: null });
        const tfdt = child(traf, 'tfdt');
        if (tfdt && tk.firstDts === null) tk.firstDts = tfdt.data[0] === 1 ? u64(tfdt.data, 4) : u32(tfdt.data, 4);

        let next = base;
        for (const trun of children(traf, 'trun')) {
          const d = trun.data;
          const ver = d[0], tf = u32(d, 0) & 0xffffff, count = u32(d, 4);
          let q = 8;
          let off = next;
          if (tf & 0x1) { off = base + i32(d, q); q += 4; }
          let firstFlags = null;
          if (tf & 0x4) { firstFlags = u32(d, q); q += 4; }
          let pos = off;
          for (let i = 0; i < count; i++) {
            let dur = def.dur, size = def.size, flags = def.flags, cto = 0;
            if (tf & 0x100) { dur = u32(d, q); q += 4; }
            if (tf & 0x200) { size = u32(d, q); q += 4; }
            if (tf & 0x400) { flags = u32(d, q); q += 4; }
            if (tf & 0x800) { cto = ver ? i32(d, q) : u32(d, q); q += 4; }
            if (i === 0 && firstFlags !== null) flags = firstFlags;
            // sample_is_non_sync_sample（bit 16）為 0 即關鍵幀
            tk.samples.push({ size, dur, sync: !(flags & 0x10000), cto });
            pos += size;
          }
          if (count) {
            tk.chunks.push({ srcStart: off, srcEnd: pos, count });
            order.push({ id, srcStart: off, srcEnd: pos });
          }
          next = pos;
        }
        prevEnd = next;
      }
    }
    if (!order.length) return null;

    // 新檔 mdat 內各分塊位置（相對 mdat 資料起點）
    let rel = 0;
    const relOf = new Map();
    for (const c of order) { relOf.set(c, rel); rel += c.srcEnd - c.srcStart; }
    const mdatDataSize = rel;
    const big = mdatDataSize + 1e6 > 0xffffffff;   // 超過 4GB 用 co64 與 64 位元 mdat

    const mvhd = child(moov, 'mvhd');
    const movieScale = mvhd.data[0] === 1 ? u32(mvhd.data, 20) : u32(mvhd.data, 12);
    let movieDur = 0;

    // 重建各軌
    const traks = children(moov, 'trak');
    for (const trak of traks) {
      const tkhd = child(trak, 'tkhd');
      const id = tkhd.data[0] === 1 ? u32(tkhd.data, 20) : u32(tkhd.data, 12);
      const tk = tracks[id];
      if (!tk) continue;
      const mdia = child(trak, 'mdia');
      const mdhd = child(mdia, 'mdhd');
      const scale = mdhd.data[0] === 1 ? u32(mdhd.data, 20) : u32(mdhd.data, 12);
      let dur = 0, bytes = 0;
      for (const s of tk.samples) { dur += s.dur; bytes += s.size; }
      tk.dur = dur;
      tk.order = order.filter((c) => c.id === id);
      const md = new Uint8Array(mdhd.data);
      setDuration(md, md[0] === 1 ? 24 : 16, md[0] === 1, dur);
      mdhd.data = md;
      const movieTrackDur = Math.round(dur / scale * movieScale);
      movieDur = Math.max(movieDur, movieTrackDur);
      const th = new Uint8Array(tkhd.data);
      setDuration(th, th[0] === 1 ? 28 : 20, th[0] === 1, movieTrackDur);
      tkhd.data = th;

      const stbl = child(child(mdia, 'minf'), 'stbl');
      const stsd = child(stbl, 'stsd');
      // 位元率：平均 = 總位元 / 秒數；最大 = 各分塊（約 1 秒）中最高的
      const secs = dur / scale || 1;
      const avg = Math.round(bytes * 8 / secs);
      let max = avg, si = 0;
      for (const c of tk.chunks) {
        let cd = 0;
        for (let k = 0; k < c.count; k++) cd += tk.samples[si + k].dur;
        si += c.count;
        if (cd > scale / 4) max = Math.max(max, Math.round((c.srcEnd - c.srcStart) * 8 / (cd / scale)));
      }
      stsd.data = patchBitrate(new Uint8Array(stsd.data), avg, max);

      tk.stbl = stbl;
      tk.stsd = stsd;
    }

    // 組 moov（chunk offset 需要 moov 大小，先用 0 算大小再填）
    const buildMoov = (dataStart) => {
      for (const trak of traks) {
        const tkhd = child(trak, 'tkhd');
        const id = tkhd.data[0] === 1 ? u32(tkhd.data, 20) : u32(tkhd.data, 12);
        const tk = tracks[id];
        if (!tk) continue;
        tk.stbl.children = [tk.stsd].concat(sampleTables(tk, (c) => dataStart + relOf.get(c), big));
      }
      const mv = new Uint8Array(mvhd.data);
      setDuration(mv, mv[0] === 1 ? 24 : 16, mv[0] === 1, movieDur);
      mvhd.data = mv;
      moov.children = moov.children.filter((c) => c.type !== 'mvex');
      return serialize(moov);
    };
    const ftypBytes = ftyp
      ? new Uint8Array(await blob.slice(ftyp.start, ftyp.start + ftyp.size).arrayBuffer())
      : box('ftyp', new Uint8Array([0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, 0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32, 0x61, 0x76, 0x63, 0x31, 0x6d, 0x70, 0x34, 0x31]));
    const mdatHdrLen = big ? 16 : 8;
    const moovSize = buildMoov(0).length;
    const dataStart = ftypBytes.length + moovSize + mdatHdrLen;
    const moovOut = buildMoov(dataStart);

    const mdatHdr = new Uint8Array(mdatHdrLen);
    const dv = new DataView(mdatHdr.buffer);
    if (big) {
      dv.setUint32(0, 1);
      dv.setUint32(8, Math.floor((mdatDataSize + 16) / 4294967296));
      dv.setUint32(12, (mdatDataSize + 16) >>> 0);
    } else {
      dv.setUint32(0, mdatDataSize + 8);
    }
    mdatHdr.set([0x6d, 0x64, 0x61, 0x74], 4);

    const parts = [ftypBytes, moovOut, mdatHdr];
    for (const c of order) parts.push(blob.slice(c.srcStart, c.srcEnd));
    return new Blob(parts, { type: 'video/mp4' });
  }

  // version 1：64 位元；version 0：32 位元
  function setDuration(b, o, v1, val) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (v1) { dv.setUint32(o, Math.floor(val / 4294967296)); dv.setUint32(o + 4, val >>> 0); }
    else dv.setUint32(o, Math.min(val, 0xffffffff));
  }

  // stts / stss / ctts / stsc / stsz / stco(co64)
  function sampleTables(tk, chunkOffset, big) {
    const s = tk.samples;
    const out = [];
    // stts：相同時長連續合併
    const stts = [];
    for (const x of s) {
      const last = stts[stts.length - 1];
      if (last && last[1] === x.dur) last[0]++; else stts.push([1, x.dur]);
    }
    out.push(fullBox('stts', 0, 0, [stts.length].concat(...stts)));
    // stss：有非關鍵幀時才需要（全部關鍵幀時省略 = 全部都是）
    if (s.some((x) => !x.sync)) {
      const idx = [];
      s.forEach((x, i) => { if (x.sync) idx.push(i + 1); });
      out.push(fullBox('stss', 0, 0, [idx.length].concat(idx)));
    }
    // ctts：有 CTS 偏移時
    if (s.some((x) => x.cto)) {
      const neg = s.some((x) => x.cto < 0);
      const ctts = [];
      for (const x of s) {
        const last = ctts[ctts.length - 1];
        if (last && last[1] === x.cto) last[0]++; else ctts.push([1, x.cto]);
      }
      out.push(fullBox('ctts', neg ? 1 : 0, 0, [ctts.length].concat(...ctts)));
    }
    // stsc：每塊樣本數相同的連續塊合併
    const stsc = [];
    tk.chunks.forEach((c, i) => {
      const last = stsc[stsc.length - 1];
      if (!last || last[1] !== c.count) stsc.push([i + 1, c.count, 1]);
    });
    out.push(fullBox('stsc', 0, 0, [stsc.length].concat(...stsc)));
    // stsz
    out.push(fullBox('stsz', 0, 0, [0, s.length].concat(s.map((x) => x.size))));
    // stco / co64
    const offs = tk.order.map(chunkOffset);
    if (big) {
      const words = [offs.length];
      for (const o of offs) words.push(Math.floor(o / 4294967296), o >>> 0);
      out.push(fullBox('co64', 0, 0, words));
    } else {
      out.push(fullBox('stco', 0, 0, [offs.length].concat(offs)));
    }
    return out;
  }

  // 在 stsd 內找 esds（AAC）或 btrt，填入平均 / 最大位元率
  function patchBitrate(b, avg, max) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let o = 0; o + 8 < b.length; o++) {
      const t = type4(b, o + 4);
      if (t === 'btrt' && u32(b, o) === 20) {
        dv.setUint32(o + 12, max);
        dv.setUint32(o + 16, avg);
      } else if (t === 'esds') {
        // ES_Descriptor(0x03) → DecoderConfigDescriptor(0x04)：objType(1) streamType(1) bufSize(3) maxBitrate(4) avgBitrate(4)
        const end = o + u32(b, o);
        for (let p = o + 12; p < end - 14; p++) {
          if (b[p] !== 0x04) continue;
          let q = p + 1, n = 0;
          while (n < 4 && (b[q] & 0x80)) { q++; n++; }
          q++;
          if (b[q] !== 0x40 && b[q] !== 0x67 && b[q] !== 0x69 && b[q] !== 0x6b) continue;   // AAC / MP3 物件類型
          dv.setUint32(q + 5, max);
          dv.setUint32(q + 9, avg);
          break;
        }
      }
    }
    return b;
  }

  return { defragment };
})();
