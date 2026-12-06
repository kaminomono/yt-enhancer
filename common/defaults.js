// 共用預設值與工具（ISOLATED world / 設定頁共用）
// 注意：同一 frame 可能被載入多次，因此不使用頂層 const/let
var YTE = globalThis.YTE || (globalThis.YTE = {});

// Firefox 版（firefox/manifest.json）與 Chromium 版共用程式碼，少數地方需要分開處理
YTE.isFirefox = (function () {
  try { return chrome.runtime.getURL('').indexOf('moz-extension:') === 0; } catch (e) { return false; }
})();

// 片段錄製格式：瀏覽器能錄 MP4 就是 MP4，否則（例如 Firefox）是 WebM；介面文字跟著顯示
YTE.clipCanMp4 = function () {
  try { return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4'); } catch (e) { return false; }
};
YTE.clipFormatName = function () { return YTE.clipCanMp4() ? 'MP4' : 'WebM'; };

YTE.DEFAULTS = {
  // ===== 版面（網頁內滿版） =====
  enableLayout: true,
  autoFullpage: true,
  autoOnLive: true,          // 直播中自動滿版
  autoOnArchive: true,       // 直播存檔自動滿版
  autoOnVideo: false,        // 一般影片自動滿版
  whitelistEnabled: false,   // 啟用白名單（關閉 = 全部頻道套用）
  whitelist: '',             // 每行一個：@handle 或 UC 開頭的頻道 ID
  chatVisibleDefault: true,  // 進入滿版時預設顯示聊天室
  chatWidthRatio: 20,        // 聊天室寬度佔視窗寬度的百分比（多螢幕寬度不同時依比例調整）
  chatMinWidth: 300,         // 最小寬度 px
  chatMaxWidth: 600,         // 最大寬度 px，0 = 不限制
  fpLikeButton: true,        // 滿版時播放器右下角顯示按讚按鈕

  // ===== 熱鍵 =====
  hkToggleFullpage: 'F2',
  hkToggleChat: 'KeyH',      // YouTube 原生 C = 字幕，改用 H
  hkScreenshot: 'F4',
  hkGif: 'F8',
  hkClip: 'F9',
  hkTimestamp: 'KeyZ',       // 記錄時間標記（另有瀏覽器全域快速鍵 Alt+Shift+Z）

  // ===== 更新 =====
  updateCheck: true,         // 每 6 小時檢查 GitHub 上是否有新版本，有的話在工具列圖示與設定頁提示（只提示，不會自動安裝）

  // ===== 截圖 =====
  enableScreenshot: true,
  ssButton: true,                           // 播放器控制列顯示截圖按鈕
  ssFormat: 'png',                          // png | jpg | webp
  ssQuality: 0.92,                          // jpg / webp 品質
  ssOutput: 'file',                         // file | clipboard | both
  ssFolder: '',                             // 下載資料夾底下的子資料夾，空白 = 下載資料夾
  ssTemplate: '{date}_{time}_{videoId}',    // 檔名範本
  ssNotify: false,                          // 截圖完成提示
  ssSound: false,                           // 截圖提示音
  ssHideDownloadUi: false,                  // 截圖下載時暫停瀏覽器下載提示

  // ===== GIF 錄製（輸出沿用截圖的資料夾與檔名範本） =====
  enableGif: true,
  gifButton: true,           // 播放器控制列顯示 GIF 按鈕
  gifMaxEdge: 0,             // 長邊上限 px，0 = 原生解析度（縱向影片限制高、橫向限制寬）
  gifFps: 15,
  gifMaxSeconds: 30,         // 超過自動停止並輸出
  gifFormat: 'gif',          // gif | apng（全彩無損，檔案大）| webp（全彩，可選品質）
  gifCapture: 'jpeg',        // jpeg = 擷取幀用 JPEG 0.92（較快）| lossless = 無損 PNG（色彩較準，較吃效能）
  gifWebpQuality: '0.9',     // WebP 品質 0.8 / 0.9 / 0.95，1 = 無損
  gifPalette: 'fixed',       // （僅 GIF）fixed = 第一幀算出的固定調色盤（避免背景閃爍）| global = 全片抽樣 | frame = 每幀重算

  // ===== MP4 片段錄製（輸出沿用截圖的資料夾與檔名範本） =====
  enableClip: true,
  clipButton: true,          // 播放器控制列顯示 REC 按鈕
  clipBitrate: 8,            // 影像位元率 Mbps
  clipMaxMinutes: 10,        // 超過自動停止並輸出，0 = 不限制
  clipRemux: true,           // 存檔前把分段式 MP4 轉成一般 MP4（不重新編碼）
  // 時間標記（清單在瀏覽器側邊欄）
  enableTimestamp: true,
  tsButton: true,            // 播放器控制列顯示「標記」按鈕
  tsLead: 0,                 // 記錄時往前提前的秒數（反應時間）
  tsUtawaku: false,          // 歌回模式：複製時用「時間 / 歌名」格式
  tsUtaFormatted: false,     // 歌回模式固定 hh:mm:ss
  tsUtaPadLeft: false,       // 歌回模式在左側補空白（預設右側）

  // ===== 畫質 =====
  enableQuality: true,
  quality: 'highest',        // highest | 2160 | 1440 | 1080 | 720 | 480 | 360 | 240 | 144
  qualityPremium: true,      // 有 Premium 高位元率時優先選用（需 YouTube Premium）

  // ===== 網址轉換 =====
  redirectShorts: true,      // /shorts/ID → /watch?v=ID
  redirectLive: true,        // /live/ID   → /watch?v=ID

  // ===== 直播時間 =====
  enableClock: true,
  clockFormat: 'yyyy/MM/dd HH:mm:ss',

  // ===== 直播觀看人數（僅直播中） =====
  viewersInBar: true,        // 控制列時間旁
  viewersOverlay: false,     // 影片角落常駐疊加
  viewersOverlayPos: 'tl',   // tl | tr | bl | br

  // ===== DVR =====
  enableDvr: true,

  // ===== 聊天室 =====
  enableChatCopy: true,
  chatCopyTrigger: 'click',  // click | alt（Alt + 點擊）
  chatCopySelection: true,   // 選取文字複製時，把貼圖轉成代碼
  enableEmojiPanel: true,    // 表情面板可調整高度（面板右上角行數選單）
  emojiRows: 4,              // 表情面板顯示行數 3～7
  enableEmojiHearts: true,   // 表情面板加入全愛心分類
  enableEmojiCustom: true,   // 表情面板加入自訂符號分類
  emojiCustomName: '自訂符號',
  emojiCustomSymbols: '★ ☆ ♪ ♫ ♡ ♥ ✿ ❀ ✧ ※ → ← ↑ ↓ ○ ● ◎ △ ▲ □ ■ ◇ ◆ ～ …',
  emojiCustomPos: 'after',   // after = 排在愛心分類後面 | before = 前面

  // ===== 頻道 / 社群 =====
  enableCommunityS0: true,   // 社群貼文圖片點擊開原圖（s0）
  enableMembersTab: true,    // 頻道首頁加入「會員影片清單」分頁
  enableCommunityDl: true,   // 社群貼文下載器
  communityDlMain: true,     // 右上角「⬇ 下載社群貼文 / 下載此貼文」主按鈕
  communityDlSingle: true,   // 每篇貼文右上角的單篇下載小按鈕
  enableAssetDl: true,       // 頻道首頁的會員徽章／表情／頭像／橫幅下載面板
  assetNameHarvest: true     // 打開表情選單時記住會員表情名稱（存在 chrome.storage.local.emojiNameCache）
};

YTE.QUALITY_OPTIONS = [
  ['highest', '最高畫質'],
  ['2160', '4K (2160p)'],
  ['1440', '2K (1440p)'],
  ['1080', '1080p'],
  ['720', '720p'],
  ['480', '480p'],
  ['360', '360p'],
  ['240', '240p'],
  ['144', '144p']
];

YTE.loadSettings = function () {
  return new Promise(function (resolve) {
    chrome.storage.local.get(YTE.DEFAULTS, function (s) { resolve(s); });
  });
};

// 熱鍵字串格式：Ctrl+Alt+Shift+Meta+<KeyboardEvent.code>
YTE.hotkeyFromEvent = function (e) {
  if (['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return null;
  var parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');
  parts.push(e.code);
  return parts.join('+');
};

YTE.hotkeyMatches = function (e, spec) {
  if (!spec) return false;
  return YTE.hotkeyFromEvent(e) === spec;
};

YTE.hotkeyLabel = function (spec) {
  if (!spec) return '（未設定）';
  return spec.split('+').map(function (p) {
    if (/^Key[A-Z]$/.test(p)) return p.slice(3);
    if (/^Digit\d$/.test(p)) return p.slice(5);
    if (p === 'Escape') return 'Esc';
    return p;
  }).join(' + ');
};
