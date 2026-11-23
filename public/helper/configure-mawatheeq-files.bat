@echo off
REM Mawatheeq Files, set up without a browser: the four folders and the link to the other branches, given straight to
REM the program running on this PC. The steps are in configure-mawatheeq-files.ps1 next to this file.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-mawatheeq-files.ps1"
pause
