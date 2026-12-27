@echo off
setlocal
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=

if not exist "node_modules\electron\dist\electron.exe" (
  echo [whale-desktop] Installing dependencies ^(npm install^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [whale-desktop] npm install failed. Check your network / npm registry.
    pause
    exit /b 1
  )
  icacls "%~dp0node_modules\electron\dist" /grant "*S-1-15-2-1:(OI)(CI)(RX)" >nul 2>&1
)

"node_modules\electron\dist\electron.exe" .
if errorlevel 1 (
  echo [whale-desktop] Exited with error code %errorlevel%.
  pause
)
endlocal
