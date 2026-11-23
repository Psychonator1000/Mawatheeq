# Mawatheeq Files, installed for good (owner, 23 November 2026: «a permanent free solution … relying on the app to be
# opened through chrome on another pc is a no no»). Run through install-mawatheeq-files.bat, as administrator, on the
# office PC that stays on. It puts mawatheeq-files.mjs in C:\Mawatheeq\Files and has Windows start it with the computer,
# hidden, before anyone signs in; a small runner starts it again within seconds if it ever stops. No browser needs to stay
# open. uninstall-mawatheeq-files.bat removes it. The only other change: the PC no longer goes to sleep on its own.
$ErrorActionPreference = 'Stop'
$home_dir = 'C:\Mawatheeq\Files'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Right-click install-mawatheeq-files.bat and choose "Run as administrator".'; exit 1 }

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Host 'Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.'; exit 1 }

New-Item -ItemType Directory -Force -Path $home_dir | Out-Null
$src = Join-Path $here 'mawatheeq-files.mjs'
if (-not (Test-Path $src)) { Write-Host 'mawatheeq-files.mjs was not found next to this file. Download all the files into one folder first.'; exit 1 }
if ((Resolve-Path $here).Path.TrimEnd('\') -ne $home_dir) { Copy-Item $src (Join-Path $home_dir 'mawatheeq-files.mjs') -Force }

# The runner: starts the program, and again after 5 seconds whenever it stops (code 3: another copy already runs).
$runner = Join-Path $home_dir 'run-mawatheeq-files.cmd'
@"
@echo off
cd /d "$home_dir"
:loop
"$node" mawatheeq-files.mjs >> "$home_dir\mawatheeq-files.log" 2>&1
if %errorlevel%==3 exit /b 0
timeout /t 5 /nobreak >nul
goto loop
"@ | Set-Content -Path $runner -Encoding ASCII

Write-Host ''
Write-Host 'Windows will ask for the password of the account that opens the office folders (the account normally used'
Write-Host 'on this PC). Windows keeps it, only to start the program with the computer.'
$cred = Get-Credential -UserName "$env:USERDOMAIN\$env:USERNAME" -Message 'Mawatheeq Files: the account that opens the office folders'
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$runner`"" -WorkingDirectory $home_dir
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Mawatheeq Files' -Action $action -Trigger $trigger -Settings $settings `
  -User $cred.UserName -Password $cred.GetNetworkCredential().Password -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName 'Mawatheeq Files'

# The other branches reach the folders only while this PC is awake.
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null

Write-Host ''
Write-Host 'Done. Mawatheeq Files now runs with this computer, hidden, and starts again by itself if it stops.'
Write-Host 'Next, on this PC: open Mawatheeq > Files > "المجلدات", choose the four folders (network paths such as'
Write-Host '\\server\share, not drive letters), then allow access from the branches.'
