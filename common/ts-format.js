// 時間標記的輸出格式（content script 與側邊欄共用）
//   ffmpeg ：00:12:34.567（-ss / -t 參數用）
//   comment：12:34、1:02:03（YouTube 留言會自動變成連結）；formatted = true 時固定 hh:mm:ss
//   seconds：754（網址 &t=754s 用）
//   twitch ：12m34s、1h2m3s
//   歌回模式：留言格式補空白到 8 字元（預設補右側）＋「 / 」＋備註（歌名）
//   parse  ：側邊欄手動輸入時間 → 秒數（12:34、1:02:03、754、754.5、12m34s、1h2m3s、00:12:34.567）
//   clipText：片段格式「HH:MM:SS.mmm~HH:MM:SS.mmm 備註」（剪輯工具批次匯入用），只輸出有終點（end）的標記
YTE.tsFormat = (() => {
  const p2 = (n) => String(n).padStart(2, '0');

  function ffmpeg(t) {
    const ms = Math.max(0, Math.floor(t * 1000));
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
    return p2(h) + ':' + p2(m) + ':' + p2(s) + '.' + String(ms % 1000).padStart(3, '0');
  }

  function split(t) {
    const r = Math.max(0, Math.round(t));   // 四捨五入到秒
    return { h: Math.floor(r / 3600), m: Math.floor(r / 60) % 60, s: r % 60, r };
  }

  function comment(t, formatted) {
    const { h, m, s } = split(t);
    if (formatted) return p2(h) + ':' + p2(m) + ':' + p2(s);
    return (h > 0 ? h + ':' + p2(m) : String(m)) + ':' + p2(s);
  }

  const seconds = (t) => split(t).r;

  function twitch(t) {
    const { h, m, s } = split(t);
    return (h > 0 ? h + 'h' : '') + (m > 0 || h > 0 ? m + 'm' : '') + s + 's';
  }

  // 歌回模式的一行
  function utawaku(t, note, opt) {
    let ts = comment(t, opt && opt.formatted);
    if (!(opt && opt.formatted) && ts.length < 8) {
      const pad = ' '.repeat(8 - ts.length);
      ts = opt && opt.padLeft ? pad + ts : ts + pad;
    }
    return ts + ' / ' + (note || '');
  }

  // 複製用：YouTube 留言格式（歌回模式時改用歌回格式）
  function commentText(entry, opt) {
    return entry.marks.map((mk) => (opt && opt.utawaku
      ? utawaku(mk.t, mk.note, opt)
      : (comment(mk.t, false) + (mk.note ? ' ' + mk.note : '')))).join('\n');
  }

  function dateText(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
      p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
  }

  // 匯出用：4 種格式並列
  function exportText(entries) {
    const head = [
      '格式：FFmpeg｜YouTube 留言｜秒數｜Twitch｜備註',
      '  FFmpeg：-ss / -t 參數，例 ffmpeg -ss 00:12:34.567 -i input.mp4 -c copy -t 00:03:00 output.mp4',
      '  YouTube 留言：貼到留言會自動變成時間連結',
      '  秒數：YouTube 網址參數，例 https://www.youtube.com/watch?v=影片ID&t=754s',
      '  Twitch：Twitch 網址參數，例 https://www.twitch.tv/videos/影片ID?t=12m34s',
      '※ 直播中記錄的時間為已直播時長，對應直播存檔的時間'
    ].join('\n');
    const blocks = entries.map((e) => {
      const lines = [
        '標題：' + (e.title || e.videoId),
        e.author ? '頻道：' + e.author : null,
        '網址：' + (e.url || 'https://www.youtube.com/watch?v=' + e.videoId),
        e.start ? '開播時間：' + dateText(Date.parse(e.start)) : null,
        ''
      ].filter((x) => x !== null);
      for (const mk of e.marks) {
        lines.push([ffmpeg(mk.t), comment(mk.t, false), seconds(mk.t), twitch(mk.t), mk.note || ''].join('｜'));
      }
      return lines.join('\n');
    });
    return head + '\n\n' + blocks.join('\n\n' + '-'.repeat(40) + '\n\n') + '\n';
  }

  // 手動輸入的時間 → 秒數；無法解析回傳 null
  function parse(text) {
    const v = String(text || '').trim().toLowerCase().replace(/：/g, ':').replace(/\s+/g, '');
    if (!v) return null;
    let m = v.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/);   // 1h2m3s、12m34s、754s
    if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    m = v.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);                  // 1:02:03、12:34、00:12:34.567
    if (m) {
      if (+m[3] >= 60 || (m[1] !== undefined && +m[2] >= 60)) return null;
      return (+m[1] || 0) * 3600 + (+m[2]) * 60 + (+m[3]);
    }
    if (/^\d+(?:\.\d+)?$/.test(v)) return +v;                              // 754、754.5
    return null;
  }

  // 複製用：片段格式，每行「起點~終點 備註」；沒有終點的標記略過，備註內換行改成空格
  function clipText(entry) {
    const lines = [];
    let skipped = 0;
    for (const mk of entry.marks) {
      if (typeof mk.end !== 'number' || !(mk.end > mk.t)) { skipped++; continue; }
      const note = String(mk.note || '').replace(/[\r\n]+/g, ' ').trim();
      lines.push(ffmpeg(mk.t) + '~' + ffmpeg(mk.end) + (note ? ' ' + note : ''));
    }
    return { text: lines.join('\n'), copied: lines.length, skipped };
  }

  return { ffmpeg, comment, seconds, twitch, utawaku, commentText, exportText, dateText, parse, clipText };
})();
