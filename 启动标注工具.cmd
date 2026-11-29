@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   小布助手 · 标注工具
echo   ----------------------------------------
echo   启动后浏览器打开： http://127.0.0.1:5199/
echo   在该页面把「标注工具」按钮拖到书签栏，
echo   以后在任意页面点书签即可标注。
echo.
echo   关掉这个窗口 = 停止服务。
echo   ----------------------------------------
echo.
node tools\annotator\serve.mjs
pause
