# Mawatheeq Files, set up without a browser (owner, 23 November 2026: Chrome would not let the Mawatheeq page reach the
# program on the same PC). Run through configure-mawatheeq-files.bat on the office PC where the program is installed.
# It asks, in small windows, for the four folders (network paths such as \\SERVER\Share\Scans) and for the connection
# code made in Mawatheeq (Files > the setup steps > «إنشاء رمز ربط»), and hands them to the running program on this PC.
# Nothing leaves this PC except to Mawatheeq's own server, as the program always does.
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5 reaches the site only over TLS 1.2.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName Microsoft.VisualBasic
$base = 'http://127.0.0.1:47821'
$origin = @{ Origin = 'https://mawatheeq.pages.dev' }
function Ask($text, $title, $default) { [Microsoft.VisualBasic.Interaction]::InputBox($text, $title, $default) }
function Put($path, $body) {
  $bytes = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
  Invoke-RestMethod -Method Put -Uri ($base + $path) -Headers $origin -ContentType 'application/json; charset=utf-8' -Body $bytes
}

try { $status = Invoke-RestMethod -Uri ($base + '/status') -Headers $origin }
catch { Write-Host 'Mawatheeq Files is not running on this PC. Run install-mawatheeq-files.bat (as administrator) first.'; exit 1 }

# The four folders: each asked with what is set now; an empty answer leaves that folder as it is.
$labels = [ordered]@{ inbox = 'الوارد من الماسح (Inbox from the scanner)'; daily = 'المسح اليومي (Daily scans)'; cases = 'ملفات القضايا (Case files)'; orders = 'أوامر الأداء (Payment orders)' }
$roots = @{}
foreach ($k in $labels.Keys) {
  $now = $status.roots.$k.path
  $answer = Ask ("Full network path of the folder:`n" + $labels[$k] + "`n`nExample: \\SERVER\Share\Scans`nLeave empty to keep: " + $now) 'Mawatheeq Files - folders' $now
  if ($answer.Trim()) { $roots[$k] = $answer.Trim() }
}
if ($roots.Count) {
  $status = Put '/roots' $roots
  foreach ($k in $labels.Keys) { Write-Host ($labels[$k] + ': ' + $status.roots.$k.path + ' -> ' + $(if ($status.roots.$k.ok) { 'OK' } else { 'NOT REACHABLE' })) }
}

# The link to the other branches: the code from Mawatheeq (id.key), with the server's public address read from the site.
$code = (Ask "Paste the connection code made in Mawatheeq (Files > «إنشاء رمز ربط»).`nLeave empty to keep the current link." 'Mawatheeq Files - connection code' '').Trim()
if ($code) {
  if (-not ($code -match '^([0-9a-f-]{36})\.([a-f0-9]{64})$')) { Write-Host 'That is not a connection code. Copy it again from Mawatheeq and run this again.'; exit 1 }
  $app = Invoke-RestMethod -Uri 'https://mawatheeq.pages.dev/app-config.json'
  $status = Put '/bridge' @{ url = $app.supabaseUrl; apikey = $app.supabasePublishableKey; id = $Matches[1]; key = $Matches[2] }
  Start-Sleep -Seconds 6
  $status = Invoke-RestMethod -Uri ($base + '/status') -Headers $origin
}
Write-Host ''
Write-Host ('Link to the other branches: ' + $status.bridge.state + $(if ($status.bridge.error) { ' - ' + $status.bridge.error } else { '' }))
if ($status.bridge.state -eq 'on') { Write-Host 'Done. Egypt can now open these folders, with no browser open on this PC.' }
