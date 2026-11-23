@echo off
REM Mawatheeq Files, installed for good: run once, as administrator (right-click > Run as administrator), on the office
REM PC that stays on, with mawatheeq-files.mjs and setup-mawatheeq-files.mjs in the same folder. Needs Node.js only.
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)
node "%~dp0setup-mawatheeq-files.mjs" install
pause
