@echo off
chcp 65001 >nul
rem 產生 Firefox 版到 dist\firefox：雙擊執行，或在任何位置執行 firefox\build.bat
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1"
if errorlevel 1 (
  echo.
  echo [失敗] 建置過程發生錯誤
)
echo.
pause
