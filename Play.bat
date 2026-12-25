@echo off
rem Double-click to play Ridgeline Works. Uses the PowerShell that comes with Windows; nothing is installed.
title Ridgeline Works
cd /d "%~dp0"
if not exist "tools\serve.ps1" (
  echo Please extract the whole ZIP first, then double-click Play.bat in the extracted folder.
  pause
  exit /b 1
)
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1"
if errorlevel 1 pause
