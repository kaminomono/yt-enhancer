# YouTube 介面增強：更新到 GitHub 上的最新版本（由根目錄的 更新.bat 呼叫）
#   - 資料夾是用 git clone 下載的：執行 git pull
#   - 其他（下載 ZIP 解壓縮的）：下載最新 ZIP 覆蓋程式檔（設定存在瀏覽器裡，不受影響）
#   - 有建置過 Firefox 版（dist\firefox）時，更新後自動重新建置
# 更新.bat 會先把本檔複製到暫存資料夾再執行，避免覆蓋到執行中的腳本
param(
  [Parameter(Mandatory = $true)][string]$Root
)
$ErrorActionPreference = 'Stop'
# 關閉下載 / 解壓縮的進度列：進度列重繪時算錯中文字寬度，會在畫面上留下疊字；關閉後下載也比較快
$ProgressPreference = 'SilentlyContinue'
$Repo = 'kaminomono/yt-enhancer'
$Branch = 'main'

function Get-Manifest($dir) {
  try { Get-Content -Raw -Encoding UTF8 (Join-Path $dir 'manifest.json') | ConvertFrom-Json } catch { $null }
}
function Get-Ver($dir) {
  $m = Get-Manifest $dir
  if ($m) { $m.version } else { '?' }
}
function Done($code) {
  Write-Host ''
  Read-Host '按 Enter 關閉視窗' | Out-Null
  exit $code
}

$Root = (Resolve-Path $Root).Path
$manifest = Get-Manifest $Root
if (-not $manifest) {
  Write-Host "找不到 manifest.json，請把 更新.bat 放在擴充功能資料夾裡執行：$Root" -ForegroundColor Red
  Done 1
}
# Firefox 建置輸出（dist\firefox 或 Release 的 firefox zip）沒有原始碼，不能直接更新
if ($manifest.browser_specific_settings) {
  Write-Host '這是 Firefox 版的建置輸出資料夾，無法直接更新。' -ForegroundColor Yellow
  Write-Host '請在原始碼資料夾（含 firefox\build.bat 的那一層）執行 更新.bat，'
  Write-Host "或到 https://github.com/$Repo/releases 下載最新的 firefox zip。"
  Done 1
}

Write-Host 'YouTube 介面增強 - 更新' -ForegroundColor Cyan
Write-Host "資料夾：$Root"
$old = Get-Ver $Root
Write-Host "目前版本：v$old"
Write-Host ''

$git = Get-Command git -ErrorAction SilentlyContinue
if ($git -and (Test-Path (Join-Path $Root '.git'))) {
  # ---------- git 模式 ----------
  Write-Host '偵測到 git 下載的資料夾，執行 git pull…'
  & git -C $Root pull --ff-only
  if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host 'git pull 失敗。常見原因：你改過的檔案與新版本衝突，或網路無法連線 GitHub。' -ForegroundColor Red
    Write-Host '可在資料夾執行 git status 查看；不需要保留自己的修改時，可改用 git stash 後再更新一次。'
    Done 1
  }
} else {
  # ---------- ZIP 模式 ----------
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('yt-enhancer-update-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'src.zip'
    Write-Host "從 GitHub 下載最新版本（$Repo）…"
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$Repo/archive/refs/heads/$Branch.zip" -OutFile $zip
    Write-Host '解壓縮…'
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $src = Get-ChildItem $tmp -Directory | Select-Object -First 1
    if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'manifest.json'))) { throw '下載的檔案內容不正確（找不到 manifest.json）' }
    Write-Host "最新版本：v$(Get-Ver $src.FullName)"
    Write-Host '覆蓋程式檔…'
    # robocopy：/E 含子資料夾、/XD 排除資料夾（dist 是建置輸出）；結束碼 0~7 代表成功
    $rcArgs = @($src.FullName, $Root, '/E', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XD', 'dist')
    & robocopy @rcArgs | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "複製檔案失敗（robocopy 結束碼 $LASTEXITCODE）；請確認沒有程式正在開啟資料夾裡的檔案" }
  } catch {
    Write-Host ''
    Write-Host ('更新失敗：' + $_.Exception.Message) -ForegroundColor Red
    Write-Host "也可以手動到 https://github.com/$Repo 下載 ZIP 覆蓋。"
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Done 1
  }
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$new = Get-Ver $Root
Write-Host ''
if ($new -eq $old) {
  Write-Host "已經是最新版本（v$new）。" -ForegroundColor Green
} else {
  Write-Host "更新完成：v$old → v$new" -ForegroundColor Green
}

# 有建置過 Firefox 版：重新建置，讓 dist\firefox 也是新版本
$ffBuilt = Test-Path (Join-Path $Root 'dist\firefox\manifest.json')
if ($ffBuilt -and (Get-Ver (Join-Path $Root 'dist\firefox')) -ne $new) {
  Write-Host ''
  Write-Host '重新建置 Firefox 版（dist\firefox）…'
  try {
    & (Join-Path $Root 'firefox\build.ps1') | Out-Null
    Write-Host 'Firefox 版已更新。' -ForegroundColor Green
  } catch {
    Write-Host ('Firefox 版建置失敗：' + $_.Exception.Message + '；請手動執行 firefox\build.bat') -ForegroundColor Red
  }
}

if ($new -ne $old) {
  Write-Host ''
  Write-Host '最後一步：讓瀏覽器載入新版本（擇一）' -ForegroundColor Cyan
  Write-Host '  ‧ 設定頁「更新」分頁按「重新載入擴充功能」'
  Write-Host '  ‧ 或到 chrome://extensions 在本擴充功能卡片上按 ↻'
  if ($ffBuilt) { Write-Host '  ‧ Firefox：about:debugging → 此 Firefox → 本擴充功能按「重新載入」' }
  Write-Host '  之後重新整理已開啟的 YouTube 分頁。設定與時間標記都會保留。'
}
Done 0
