@echo off
REM Mawatheeq Files, installed for good: double-click once on the office PC that stays on, with mawatheeq-files.mjs and
REM setup-mawatheeq-files.mjs in the same folder. Asks for no account or password; starts hidden at every sign-in.
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)
node "%~dp0setup-mawatheeq-files.mjs" install
pause
