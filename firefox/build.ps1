# 產生 Firefox 版：把共用程式碼複製到 dist/firefox，並換上 firefox/manifest.json
# 用法（在專案根目錄）：powershell -ExecutionPolicy Bypass -File firefox/build.ps1
# 修改版本號、權限或 content_scripts 時，manifest.json 與 firefox/manifest.json 兩邊都要改
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out  = Join-Path $root 'dist/firefox'

$dirs  = 'chat','common','content','lib','main-world','offscreen','options','sidepanel'
$files = 'background.js','LICENSE','manifest.json'

# 只清除本腳本產生的項目；放在 dist/firefox 裡的其他檔案（例如測試輸出）不會被刪除
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($n in $dirs + $files) {
  $p = Join-Path $out $n
  if (Test-Path $p) { Remove-Item -Recurse -Force $p }
}

Copy-Item (Join-Path $root 'background.js') $out
foreach ($d in $dirs) {
  Copy-Item -Recurse (Join-Path $root $d) $out
}
Copy-Item (Join-Path $root 'LICENSE') $out
Copy-Item (Join-Path $PSScriptRoot 'manifest.json') $out

Write-Host "Firefox 版已輸出到 $out"
Write-Host "測試：about:debugging → 此 Firefox → 載入暫用附加元件 → 選 dist/firefox/manifest.json"
Write-Host "打包：cd dist/firefox; web-ext build"
