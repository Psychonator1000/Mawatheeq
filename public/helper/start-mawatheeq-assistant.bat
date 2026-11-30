@echo off
REM Mawatheeq assistant station: answers the questions asked in Mawatheeq. Keep this window open.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
:loop
node mawatheeq-assistant.mjs
echo Stopped. Restarting in 5 seconds...
timeout /t 5 /nobreak >nul
goto loop
