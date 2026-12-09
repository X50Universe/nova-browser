# Dong bo gio Windows luc khoi dong (NTP).
# Chay: powershell -ExecutionPolicy Bypass -File tools\sync-time.ps1
# Task Scheduler: NovaSyncTime (At startup)

$ErrorActionPreference = 'Continue'
# ProgramData: ca user lan SYSTEM deu ghi/doc duoc
$logDir = Join-Path $env:ProgramData 'NovaSyncTime'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'sync.log'

function Write-Log([string]$msg) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $log -Value $line -Encoding UTF8
}

Write-Log 'bat dau dong bo gio'

try {
  Set-Service -Name W32Time -StartupType Automatic -ErrorAction SilentlyContinue
  $svc = Get-Service W32Time
  if ($svc.Status -ne 'Running') {
    Start-Service W32Time
    Start-Sleep -Seconds 2
  }

  # Peer NTP mac dinh Microsoft + 1 nguon du phong
  & w32tm /config /manualpeerlist:"time.windows.com,0x9 time.nist.gov,0x9" /syncfromflags:manual /update | Out-Null
  & w32tm /resync /force 2>&1 | ForEach-Object { Write-Log ("w32tm: " + $_) }

  $st = & w32tm /query /status 2>&1 | Out-String
  Write-Log ($st.Trim())
  Write-Log 'xong'
} catch {
  Write-Log ('LOI: ' + $_.Exception.Message)
  exit 1
}
