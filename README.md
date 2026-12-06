# YouTube 介面增強（yt-enhancer）v0.8.0

Chrome / Edge / Brave 與 Firefox 用的 YouTube 增強擴充功能（Manifest V3）：網頁內滿版、截圖、GIF／APNG／WebP 動圖與 MP4 片段錄製、固定畫質、解鎖 DVR 回放、直播實際時刻與觀看人數、時間標記（側邊欄清單、歌回模式）、Shorts／Live 網址轉換、聊天室貼圖代碼複製與表情面板、社群貼文／會員徽章／自訂表情下載器等。所有功能都能在設定頁個別開關。

完整功能說明請看 [說明書.txt](說明書.txt)。

## 截圖

**直播畫面**：網頁內滿版、控制列的截圖／GIF／REC 按鈕、直播實際時刻與觀看人數、右下角按讚按鈕；聊天室表情面板可調行數並加入愛心分類

![直播畫面](docs/screenshots/live-fullpage.webp)

<sub>畫面擷取自頻道 [大空スバル](https://www.youtube.com/channel/UCvzGlP9oQwU--Y0r9id_jnA)</sub>

**頻道下載面板**：頻道標頭下方可下載會員徽章、自訂表情符號、頭像、橫幅；分頁列多出「會員影片清單」

![頻道下載面板](docs/screenshots/channel-asset-download.webp)

<sub>畫面擷取自頻道 [久遠たま](https://www.youtube.com/channel/UCBC7vYFNQoGPupe5NxPG4Bw)</sub>

**社群貼文下載器**：右上角一鍵下載全部貼文，每篇貼文右上角可單篇下載

![社群貼文下載器](docs/screenshots/community-post-download.png)

<sub>畫面擷取自頻道 [赤井はあと](https://www.youtube.com/channel/UC1CfXB_kRs3C-zaeTG3oGyg)</sub>

## 安裝：Chrome / Edge / Brave
1. 下載本專案（`git clone` 或 GitHub 上的 Code → Download ZIP 後解壓縮）
2. 開啟擴充功能頁：Chrome `chrome://extensions`／Edge `edge://extensions`／Brave `brave://extensions`
3. 開啟右上角「開發人員模式」→「載入未封裝項目」→ 選擇 `yt-enhancer` 資料夾
4. 更新後：在擴充功能卡片上按「重新載入」（↻），**再重新整理已開啟的 YouTube 分頁**
5. 點工具列上的擴充圖示開啟時間標記側邊欄；設定頁在擴充圖示的右鍵選單「選項」

## 更新
有新版本時，工具列擴充圖示會顯示 **NEW**，設定頁與側邊欄上方也會出現「⬆ 有新版本」提示（每 6 小時檢查一次 GitHub，可在設定頁「更新」分頁關閉或立即檢查；只提示，不會自動安裝）。

1. 雙擊擴充功能資料夾裡的 **`更新.bat`**
   - 用 `git clone` 下載的資料夾：自動執行 `git pull`
   - 下載 ZIP 解壓縮的資料夾：自動下載最新 ZIP 覆蓋程式檔
   - 有建置過 Firefox 版（`dist/firefox`）時會一併重新建置
2. 完成後在設定頁「更新」分頁按「重新載入擴充功能」，或到 `chrome://extensions` 按 ↻（Firefox：`about:debugging` →「此 Firefox」→「重新載入」）
3. 重新整理已開啟的 YouTube 分頁

設定與時間標記存在瀏覽器裡，更新後都會保留。

## 安裝：Firefox（128 以上）
Firefox 版與 Chromium 版共用同一份程式碼，只有 manifest 不同（`firefox/manifest.json`）。
1. 雙擊 `firefox/build.bat`（或在 PowerShell 執行 `powershell -ExecutionPolicy Bypass -File firefox/build.ps1`），會輸出到 `dist/firefox`；`dist/firefox` 裡自己放的其他檔案（例如測試輸出）不會被刪除
2. 測試：Firefox 開啟 `about:debugging` →「此 Firefox」→「載入暫用附加元件」→ 選 `dist/firefox/manifest.json`
3. 打包：`cd dist/firefox` 後執行 `web-ext build`（或 `web-ext sign`；AMO 的 JWT 金鑰請勿提交到 repo）
4. 修改版本號、權限或 content_scripts 時，`manifest.json` 與 `firefox/manifest.json` 兩邊都要改

Firefox 版的差異：
- 動圖（GIF / APNG / WebP）直接在背景頁編碼（Firefox 沒有 offscreen document）
- 不支援「暫停瀏覽器下載提示」（Firefox 沒有對應 API，設定開了也不會生效）
- 片段錄製：Firefox 不支援錄製 MP4，改錄 WebM（VP8 + Opus），介面顯示為「WebM 片段錄製」，存檔前自動補上影片長度
- 時間標記清單使用 Firefox 的側邊欄（`sidebar_action`），點工具列擴充圖示切換；設定頁從 `about:addons` 開啟

## 預設熱鍵
設定頁「熱鍵」分頁可自訂（Backspace / Delete 清除）。

| 熱鍵 | 功能 |
|---|---|
| F2 | 切換網頁內滿版 / 一般顯示 |
| H | 顯示 / 隱藏聊天室（僅滿版時） |
| F4 | 截圖 |
| F8 | 開始 / 停止錄製 GIF（或 APNG / WebP） |
| F9 | 開始 / 停止錄製 MP4 片段 |
| Z | 記錄時間標記 |
| F | 真全螢幕（YouTube 原生） |

焦點在聊天室時熱鍵一樣有效；在輸入框打字時只有 F1～F12 會觸發。

瀏覽器全域快速鍵（Chrome：`chrome://extensions/shortcuts`；Firefox：`about:addons` → 齒輪 → 管理擴充套件快速鍵）：`Alt+Shift+Z` 記錄時間標記、`Alt+Shift+X` 開啟時間標記側邊欄。

## 功能一覽
- **網頁內滿版**：播放器填滿視窗、聊天室固定右側並可拖曳調整寬度；直播中／直播存檔可自動進入，支援頻道白名單
- **截圖**：原生解析度，PNG / JPG / WebP，存檔或複製到剪貼簿，可自訂子資料夾與檔名範本（`{date}_{time}_{videoId}` 等）
- **動圖錄製**：GIF（256 色）／APNG（全彩無損）／WebP，可設幀率、尺寸、時間上限與調色盤模式
- **MP4 片段錄製**：含聲音，跟隨播放畫質；存檔前自動轉成一般 MP4（不重新編碼）
- **固定畫質**：4K～144p 或最高畫質，可優先選用 Premium 高位元率
- **解鎖 DVR 回放**：關閉 DVR 的直播也能倒轉，回放上限放寬到 7 天
- **直播時間與觀看人數**：控制列顯示目前畫面的實際時刻，直播中顯示觀看人數
- **時間標記**：Z / Alt+Shift+Z / 控制列按鈕記錄時間點（直播中記錄已直播時長，對得上存檔）；側邊欄可輸入備註或歌名、點時間跳轉、複製 YouTube 留言格式（含歌回模式）、匯出 FFmpeg／留言／秒數／Twitch 四種格式
- **網址轉換**：`/shorts/ID`、`/live/ID` → `/watch?v=ID`
- **聊天室**：點會員貼圖複製代碼（`:_xxx:`）、Ctrl+C 自動轉代碼；表情面板可調 3～7 行，加入愛心與自訂符號分類
- **頻道 / 社群**：社群圖片開原圖（s0）、社群貼文下載成 ZIP（附離線閱讀器）、會員徽章／自訂表情／頭像／橫幅下載、會員影片清單分頁

## 專案結構
```
├─ manifest.json        擴充設定
├─ background.js        下載處理、GIF 編碼轉送
├─ common/defaults.js   預設值與共用工具
├─ content/             YouTube 頁面功能（滿版、截圖、GIF、MP4、時間、人數、時間標記、社群原圖…）
├─ sidepanel/           時間標記側邊欄
├─ main-world/          在網頁本身環境執行：DVR 解鎖、畫質控制、會員影片清單分頁、
│                       社群貼文下載器、會員徽章等下載器、聊天室輔助
├─ chat/                聊天室功能（貼圖代碼複製、表情面板）
├─ offscreen/           GIF / 動圖編碼頁面
├─ options/             設定頁
├─ lib/                 第三方函式庫（gifenc、JSZip）
├─ firefox/             Firefox 版 manifest 與建置腳本（build.bat / build.ps1 → dist/firefox）
├─ tools/update.ps1     一鍵更新腳本（由根目錄的 更新.bat 呼叫）
├─ tools/reader-generator/  社群貼文閱讀器產生器（Python）
├─ 更新.bat             一鍵更新到 GitHub 最新版本
└─ 說明書.txt           完整使用說明
```

## 社群貼文閱讀器產生器
`tools/reader-generator/` 是配套的桌面小工具：選擇已解壓的「頻道名稱/」資料夾（內含 post001、post002…），在上一層產生 `頻道名稱_閱讀器.html` 離線閱讀器（側欄、搜尋、新舊排序、深淺色、點圖放大、會員篩選）。

- **直接使用**：到 [Releases](../../releases) 下載 `YouTube社群貼文閱讀器產生器.exe`（Windows）
- **用 Python 執行**：`python tools/reader-generator/build_reader_gui.py`（需 Python 3.9+，內建 tkinter 即可，無其他相依套件）
- **自行打包 exe**：安裝 `pyinstaller` 後執行 `tools/reader-generator/打包exe.bat`

詳細說明見 [YouTube社群貼文閱讀器產生器-說明.txt](tools/reader-generator/YouTube社群貼文閱讀器產生器-說明.txt)。

## 注意事項
- 變更「解鎖 DVR 回放」設定後需重新整理 YouTube 頁面；若同時安裝 DVR-chan 等同類使用者腳本，請擇一使用
- 社群圖片開原圖、會員影片清單分頁、聊天室表情面板、社群貼文下載器、會員徽章等下載器已內建；若原本有使用對應的油猴腳本，請在 Tampermonkey 停用，避免重複執行
- 截圖／錄影存到下載資料夾最上層而不是指定子資料夾時，代表瀏覽器下載功能失敗、改用了備援方式，歡迎回報

## 授權
本專案以 [MIT](LICENSE) 授權釋出。

內含第三方函式庫：
- [gifenc](https://github.com/mattdesl/gifenc)：MIT，見 [lib/gifenc-LICENSE.md](lib/gifenc-LICENSE.md)
- [JSZip](https://github.com/Stuk/jszip)：MIT / GPLv3 雙授權，見 [lib/jszip-LICENSE.md](lib/jszip-LICENSE.md)（本專案採用其 MIT 授權）

## 參考來源與致謝
以下功能參考了其他專案的功能構想或做法，程式碼皆為本專案重新撰寫，未沿用原專案的原始碼、圖示或音效檔：

| 功能 | 參考來源 | 原專案授權 |
|---|---|---|
| 截圖 | [Screenshot YouTube](https://github.com/FutureMillennium/Screenshot-YouTube)（Zdeněk Gromnica aka FutureMillennium） | 未標示 |
| 解鎖 DVR 回放 | [DVR-chan（原 YTBetter）](https://greasyfork.org/scripts/459535)（copyMister） | MIT |
| Premium 高位元率優先 | [YouTube HD Premium](https://greasyfork.org/scripts/498145)（ElectroKnight22） | MIT |
| Shorts／Live 網址轉換 | [Youtube shorts redirect](https://greasyfork.org/scripts/439993)（Fuim） | GPLv2 |
| 社群圖片開原圖（s0） | [Youtube community post click to view full size image](https://greasyfork.org/scripts/452960)（CZX Fuckerman） | GPL |
| 直播實際時刻 | [Youtube Live Clock](https://greasyfork.org/scripts/453367)（DerekHuang） | 未標示 |
| 時間標記 | 影片時間標記抓取器 v1.2.9（作者與發布來源不明） | 未標示 |

以下功能沿用並修改了其他專案的原始碼，保留原作者的版權宣告：
- 會員徽章／自訂表情／頭像／橫幅下載器：改寫自 kkom kbro 的 [YouTube 會員徽章及自訂表情符號圖標下載器](https://greasyfork.org/scripts/511962)（MIT），版權宣告見 [main-world/asset-dl.js](main-world/asset-dl.js) 開頭

由作者自己的使用者腳本改寫整合：社群貼文下載器、會員影片清單分頁、聊天室表情面板。
