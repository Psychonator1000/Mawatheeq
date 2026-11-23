@echo off
REM Stops Mawatheeq Files starting with Windows and stops it now (run as administrator). Its folder and settings in
REM C:\Mawatheeq\Files are left as they are; delete the folder by hand if it is no longer wanted.
chcp 65001 >nul
node "%~dp0setup-mawatheeq-files.mjs" uninstall
pause
