@echo off
REM Mawatheeq Files, installed for good: run once, as administrator (right-click > Run as administrator), on the office
REM PC that stays on, with mawatheeq-files.mjs and install-mawatheeq-files.ps1 in the same folder. The steps are in the
REM .ps1 file next to this one.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-mawatheeq-files.ps1"
pause
