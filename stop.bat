@echo off
setlocal
title Smart Cafe - Dung ung dung
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-all.ps1" -Stop %*
set "SMART_CAFE_EXIT=%ERRORLEVEL%"
if %SMART_CAFE_EXIT% NEQ 0 (
    if not "%SMART_CAFE_NO_PAUSE%"=="1" pause
) else (
    if not "%SMART_CAFE_NO_PAUSE%"=="1" timeout /t 3 >nul
)
exit /b %SMART_CAFE_EXIT%
