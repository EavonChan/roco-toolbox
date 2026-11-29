@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   小布助手 · 原型画布
echo   ----------------------------------------
echo   直接用浏览器打开 tools\canvas\canvas.html
echo   左边点组件 → 画布上拖动/改属性 → 导出 HTML
echo   ----------------------------------------
start "" "tools\canvas\canvas.html"
