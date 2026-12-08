param([switch]$Remove)

$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop '聯盟戰棋小工具.lnk'

if ($Remove) {
  if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force; Write-Host "已刪除捷徑：$lnk" }
  else { Write-Host '桌面上沒有這個捷徑。' }
  exit 0
}

$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electron)) {
  Write-Host '找不到 Electron，請先執行 npm install。'
  exit 1
}
if (-not (Test-Path -LiteralPath (Join-Path $root 'dist\index.html'))) {
  Write-Host '找不到 dist\index.html，先建置網頁…'
  Push-Location -LiteralPath $root
  cmd /c "npm run build"
  Pop-Location
  if ($LASTEXITCODE -ne 0) { exit 1 }
}

$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = $electron
$s.Arguments = '"' + (Join-Path $root 'desktop\main.cjs') + '"'
$s.WorkingDirectory = $root
$s.IconLocation = (Join-Path $root 'build\icon.ico') + ',0'
$s.Description = '聯盟戰棋小工具（TFT Toolkit）'
$s.WindowStyle = 1
$s.Save()
Write-Host "已建立捷徑：$lnk"
