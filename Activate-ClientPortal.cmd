@echo off
title softwaresoft Device Desk - Client portal setup
powershell.exe -NoProfile -File "%~dp0Activate-ClientPortal.ps1"
echo.
echo Press any key to close this window.
pause >nul
