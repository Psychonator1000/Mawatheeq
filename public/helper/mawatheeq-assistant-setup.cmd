@echo off
REM Mawatheeq assistant: set up once on the computer that holds the office's local model (owner, 23 December 2026: "a plug
REM and play solution"). Downloaded from the assistant page with this computer's link already in it, so nothing is typed.
REM It puts Node.js and the station in this account's own folder, starts it hidden with Windows, and finds the model
REM program by itself. No administrator, no password, no PowerShell; Windows 10 (2018) or later. Run again to update.
chcp 65001 >nul
setlocal
set "SITE=https://app.mawatheeq.net"
set "MAWATHEEQ_CODE=__CODE__"
set "HOME_DIR=%LOCALAPPDATA%\Mawatheeq\Assistant"
set "NODE_VER=v26.15.0"
set "NODE_SHA=879421a4c4fc4c77a55c8e12ac1e1dadb3c4d4a52292d89d86a853468ba97f53"
set "NODE_EXE=%HOME_DIR%\node\node.exe"
set "ZIP=%TEMP%\mawatheeq-assistant-node.zip"
echo Mawatheeq assistant setup
echo.
where curl.exe >nul 2>nul || (echo This Windows has no curl. Windows 10 from 2018 or later is needed. & goto failed)
if not exist "%HOME_DIR%" mkdir "%HOME_DIR%" || goto failed
if exist "%NODE_EXE%" goto files
echo Downloading Node.js %NODE_VER%, about 40 MB...
curl.exe -fL --retry 3 -o "%ZIP%" "https://nodejs.org/dist/%NODE_VER%/node-%NODE_VER%-win-x64.zip" || goto failed
REM Only the exact file Node.js published is used.
certutil -hashfile "%ZIP%" SHA256 | findstr /i /x "%NODE_SHA%" >nul || (echo The Node.js download does not match its published checksum. & del "%ZIP%" & goto failed)
if exist "%HOME_DIR%\node-%NODE_VER%-win-x64" rmdir /s /q "%HOME_DIR%\node-%NODE_VER%-win-x64"
tar -xf "%ZIP%" -C "%HOME_DIR%" || goto failed
del "%ZIP%"
if exist "%HOME_DIR%\node" rmdir /s /q "%HOME_DIR%\node"
move "%HOME_DIR%\node-%NODE_VER%-win-x64" "%HOME_DIR%\node" >nul || goto failed
:files
echo Downloading the assistant station...
curl.exe -fsSL --retry 3 -o "%HOME_DIR%\mawatheeq-assistant.mjs.new" "%SITE%/helper/mawatheeq-assistant.mjs" || goto failed
move /y "%HOME_DIR%\mawatheeq-assistant.mjs.new" "%HOME_DIR%\mawatheeq-assistant.mjs" >nul || goto failed
"%NODE_EXE%" "%HOME_DIR%\mawatheeq-assistant.mjs" install || goto failed
timeout /t 15
REM This file carries the link's key: it removes itself once the computer is set up.
(goto) 2>nul & del "%~f0"
:failed
echo.
echo The setup did not finish. Check the message above and the internet connection, then run this file again.
pause
exit /b 1
