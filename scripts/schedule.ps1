param(
  [string]$Time = '06:00',
  [string]$Rank = 'PLATINUM',
  [switch]$WithRiot,
  [int]$Minutes = 30,
  [string]$Platform = 'tw2',
  [switch]$Remove,
  [switch]$Status
)

$taskName = 'TFT Toolkit 每日陣容更新'
$oldNames = @('TFT Toolkit 每日對戰統計')
$daily = Join-Path $PSScriptRoot 'daily.ps1'

if ($Remove) {
  foreach ($n in @($taskName) + $oldNames) { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }
  Write-Host "已移除排程「$taskName」。"
  exit 0
}

if ($Status) {
  $t = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if (-not $t) { Write-Host '尚未設定排程。'; exit 1 }
  $i = Get-ScheduledTaskInfo -TaskName $taskName
  Write-Host "排程：$taskName"
  Write-Host "上次執行：$($i.LastRunTime)（結果代碼 $($i.LastTaskResult)，0 為成功）"
  Write-Host "下次執行：$($i.NextRunTime)"
  $logDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts\.cache\logs'
  $last = Get-ChildItem -Path $logDir -Filter 'daily-*.log' -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
  if ($last) { Write-Host "最新記錄：$($last.FullName)"; Get-Content -LiteralPath $last.FullName -Tail 4 -Encoding utf8 }
  exit 0
}

foreach ($n in $oldNames) { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }

$at = [datetime]::ParseExact($Time, 'HH:mm', $null)
$arg = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$daily`" -Rank $Rank"
if ($WithRiot) { $arg += " -WithRiot -Minutes $Minutes -Platform $Platform" }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -Daily -At $at
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description '從 MetaTFT 更新 TFT 陣容排行、站位與裝備（tft-toolkit）' -Force | Out-Null

Write-Host "已設定：每天 $Time 從 MetaTFT 更新陣容（$Rank 以上）。"
if ($WithRiot) {
  Write-Host "另外會用 Riot 金鑰收集 $Minutes 分鐘對戰（伺服器 $Platform）；開發金鑰 24 小時過期，要先用 npm run key 更新。"
}
Write-Host '查看狀態：npm run schedule:status　移除：npm run schedule:remove'
