@echo off
REM Stops Mawatheeq Files starting with Windows and stops it now (run as administrator). Its folder and settings in
REM C:\Mawatheeq\Files are left as they are; delete the folder by hand if it is no longer wanted.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "Stop-ScheduledTask -TaskName 'Mawatheeq Files' -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName 'Mawatheeq Files' -Confirm:$false -ErrorAction SilentlyContinue; Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*mawatheeq-files.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Mawatheeq Files no longer starts with Windows.
pause
