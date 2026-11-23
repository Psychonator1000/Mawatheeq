@echo off
REM Mawatheeq Files, set up without a browser: the four folders and the link to the other branches, given straight to
REM the program running on this PC. Needs setup-mawatheeq-files.mjs in the same folder, and Node.js only.
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)
node "%~dp0setup-mawatheeq-files.mjs" configure
pause
