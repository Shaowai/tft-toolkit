param(
  [string]$Rank = 'PLATINUM',
  [int]$Days = 3,
  [switch]$Scrape
)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

$logDir = Join-Path $root 'scripts\.cache\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("daily-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmm'))

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  "找不到 node，請確認 Node.js 已安裝並在 PATH 中。" | Out-File -FilePath $log -Encoding utf8
  exit 1
}

function Invoke-Step([string]$title, [string]$args_) {
  "=== $title 開始 $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Out-File -FilePath $log -Append -Encoding utf8
  cmd /c "`"$node`" $args_ >> `"$log`" 2>&1"
  $c = $LASTEXITCODE
  "=== $title 結束 $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')，結束碼 $c ===" | Out-File -FilePath $log -Append -Encoding utf8
  return $c
}

if (-not $Scrape) {
  $code = Invoke-Step '下載網站上的最新資料' "scripts\pull-data.mjs"
  Get-ChildItem -Path $logDir -Filter 'daily-*.log' | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Force
  exit $code
}

$code = Invoke-Step 'MetaTFT 陣容' "scripts\metatft.mjs --rank $Rank --days $Days"
if ($code -eq 0) {
  Invoke-Step '版本趨勢快照' "scripts\history.mjs" | Out-Null
  if (Test-Path (Join-Path $root 'scripts\metatft-augments.mjs')) {
    Invoke-Step '海克斯排行' "scripts\metatft-augments.mjs --rank $Rank --days $Days" | Out-Null
  }
}

Get-ChildItem -Path $logDir -Filter 'daily-*.log' | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Force
exit $code
