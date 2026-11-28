@echo off
chcp 65001
cd /d "%~dp0"

pyinstaller --onefile --windowed --name "YouTube社群貼文閱讀器產生器" build_reader_gui.py

REM 清理不需要的檔案
echo.
echo [搬移] 將執行檔移至當前目錄...
move /y "dist\YouTube社群貼文閱讀器產生器.exe" ".\"

echo [清理] 移除臨時檔案...
rmdir /s /q build >nul 2>&1
del YouTube社群貼文閱讀器產生器.spec >nul 2>&1
rmdir /s /q dist >nul 2>&1

echo [完成] 已清理 build/dist 資料夾 和 .spec 檔案
echo.
echo 🎉 打包完成！最終檔案：
echo YouTube社群貼文閱讀器產生器.exe

pause