@echo off
rem Double-click to run the site on this computer and get a public link for it.
rem To let only one person in:  share_local.bat -Email owner@gmail.com
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0share_local.ps1" %*
echo.
pause
