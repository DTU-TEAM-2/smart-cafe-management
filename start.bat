@echo off
setlocal
title Smart Cafe - Khoi dong nhanh
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-all.ps1" %*
set "SMART_CAFE_EXIT=%ERRORLEVEL%"
if %SMART_CAFE_EXIT% NEQ 0 (
    if not "%SMART_CAFE_NO_PAUSE%"=="1" pause
) else (
    if not "%SMART_CAFE_NO_PAUSE%"=="1" timeout /t 4 >nul
)
exit /b %SMART_CAFE_EXIT%
