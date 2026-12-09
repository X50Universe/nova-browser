# Cai Scheduled Task: moi lan Windows khoi dong -> dong bo gio.
# Can quyen Admin. Chay:
#   powershell -ExecutionPolicy Bypass -File tools\install-sync-time-task.ps1

#Requires -RunAsAdministrator

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $PSScriptRoot 'sync-time.ps1'
if (-not (Test-Path $script)) { throw "Khong thay $script" }

$taskName = 'NovaSyncTime'
$arg = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
# AtStartup: ngay khi Windows boot (truoc khi user login)
$triggerBoot = New-ScheduledTaskTrigger -AtStartup
# AtLogOn: them lan nua khi user dang nhap (phong firewall/NTP cham luc boot)
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn

$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 5)

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger @($triggerBoot, $triggerLogon) `
  -Principal $principal `
  -Settings $settings `
  -Description 'Dong bo gio Windows (NTP) luc khoi dong / dang nhap — Nova' `
  -Force | Out-Null

# Dam bao dich vu thoi gian tu chay sau reboot
Set-Service -Name W32Time -StartupType Automatic
Start-Service W32Time -ErrorAction SilentlyContinue

Write-Host "OK — da cai task '$taskName' (At startup + At logon)"
Write-Host "Log: $env:ProgramData\NovaSyncTime\sync.log"
Write-Host "Thu ngay: schtasks /Run /TN $taskName"
Get-ScheduledTask -TaskName $taskName | Format-List TaskName,State,Description
