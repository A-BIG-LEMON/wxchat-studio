param(
  [int]$CdpPort = 9223,
  [int]$TimeoutSeconds = 180
)

# Real portable v2.0 EXE smoke: WebView2 CDP + native Windows dialogs.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$stage = Join-Path $root 'release\WxChat-Studio-2.0.0-Windows-x64-portable'
$exe = Join-Path $stage 'wxchat-studio.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "Portable EXE not found: $exe" }
$outDir = Join-Path $root 'artifacts\v20\release-smoke'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$dialogDir = Join-Path $env:TEMP 'wxchat-release-smoke-v20'
New-Item -ItemType Directory -Force -Path $dialogDir | Out-Null
$projectPath = Join-Path $dialogDir 'release-smoke-v20.wxchat'
$pngPath = Join-Path $dialogDir 'release-smoke-v20-export.png'
$stopFile = Join-Path $outDir 'helper.stop'
$helperLog = Join-Path $outDir 'dialog-helper.log'
$helperErrLog = Join-Path $outDir 'dialog-helper.err.log'
$nodeLog = Join-Path $outDir 'smoke-node.log'
$nodeErrLog = Join-Path $outDir 'smoke-node.err.log'
foreach ($file in @($stopFile, $helperLog, $helperErrLog, $nodeLog, $nodeErrLog, $projectPath, $pngPath)) {
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
}

try {
  $probe = Invoke-RestMethod -Uri "http://127.0.0.1:$CdpPort/json/version" -TimeoutSec 1
  if ($probe) { throw "CDP port $CdpPort already in use. Close any earlier test EXE before running this script." }
} catch {
  if ($_.Exception.Message -like 'CDP port*') { throw }
}

$helperScript = Join-Path $PSScriptRoot 'dialog-helper.ps1'
$pwshExe = (Get-Process -Id $PID).Path
$helperArgs = @(
  '-NoProfile', '-File', $helperScript,
  '-ProjectPath', $projectPath, '-PngPath', $pngPath,
  '-StopFile', $stopFile, '-LogPath', $helperLog,
  '-TimeoutSeconds', "$TimeoutSeconds"
)
$helper = Start-Process -FilePath $pwshExe -ArgumentList $helperArgs -PassThru -WindowStyle Hidden `
  -RedirectStandardError $helperErrLog -RedirectStandardOutput (Join-Path $outDir 'dialog-helper.out.log')

$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
# Use an isolated WebView2 profile for the smoke run. If the installed copy of
# the app is already open, sharing its default profile would make the new
# process reuse an existing browser process that has no debugging port.
$webviewProfile = Join-Path $dialogDir 'webview2-profile'
$env:WEBVIEW2_USER_DATA_FOLDER = $webviewProfile
$env:SMOKE_DIALOG_DIR = $dialogDir
$env:SMOKE_CDP_PORT = "$CdpPort"
$app = $null
$nodeExit = 1
try {
  $app = Start-Process -FilePath $exe -WorkingDirectory $stage -PassThru
  $cdpReady = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $version = Invoke-RestMethod -Uri "http://127.0.0.1:$CdpPort/json/version" -TimeoutSec 1
      if ($version) { $cdpReady = $true; break }
    } catch {}
  }
  if (-not $cdpReady) { throw 'WebView2 CDP endpoint did not become ready.' }

  $nodeProc = Start-Process -FilePath 'node' -ArgumentList (Join-Path $PSScriptRoot 'smoke-release-v20.mjs') `
    -NoNewWindow -Wait -PassThru -RedirectStandardOutput $nodeLog -RedirectStandardError $nodeErrLog
  $nodeExit = $nodeProc.ExitCode
  if (Test-Path -LiteralPath $projectPath) {
    Copy-Item -LiteralPath $projectPath -Destination (Join-Path $outDir 'release-smoke-v20.wxchat') -Force
  }
} finally {
  Set-Content -LiteralPath $stopFile -Value 'stop' -Encoding UTF8
  if ($helper -and -not $helper.HasExited) {
    $helper.WaitForExit(4000) | Out-Null
    if (-not $helper.HasExited) { Stop-Process -Id $helper.Id -Force -ErrorAction SilentlyContinue }
  }
  if ($app -and -not $app.HasExited) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
    $app.WaitForExit(5000) | Out-Null
  }
  if ($app) {
    # The browser child processes exit shortly after their host process.
    for ($i = 0; $i -lt 20; $i++) {
      try {
        $lock = [System.IO.File]::Open((Join-Path $webviewProfile 'lockfile'), 'Open', 'ReadWrite', 'None')
        $lock.Close()
        break
      } catch {
        Start-Sleep -Milliseconds 250
      }
    }
  }
  if (Test-Path -LiteralPath $webviewProfile) {
    $resolvedProfile = (Resolve-Path -LiteralPath $webviewProfile).Path
    $expectedProfile = Join-Path ([System.IO.Path]::GetFullPath($dialogDir)) 'webview2-profile'
    if ($resolvedProfile -eq $expectedProfile) {
      Remove-Item -LiteralPath $resolvedProfile -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  Remove-Item Env:WEBVIEW2_USER_DATA_FOLDER -ErrorAction SilentlyContinue
  Remove-Item Env:SMOKE_DIALOG_DIR -ErrorAction SilentlyContinue
  Remove-Item Env:SMOKE_CDP_PORT -ErrorAction SilentlyContinue
  # The saved project and exported PNGs have already been copied to
  # artifacts/v20/release-smoke; remove our temporary dialog/profile folder.
  if (Test-Path -LiteralPath $dialogDir) {
    $resolvedDialogDir = (Resolve-Path -LiteralPath $dialogDir).Path
    $expectedDialogDir = Join-Path $env:TEMP 'wxchat-release-smoke-v20'
    if ($resolvedDialogDir -eq $expectedDialogDir) {
      Remove-Item -LiteralPath $resolvedDialogDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Host '--- dialog helper log ---'
  if (Test-Path -LiteralPath $helperLog) { Get-Content -LiteralPath $helperLog -Encoding UTF8 }
  if (Test-Path -LiteralPath $helperErrLog) {
    $helperErrText = Get-Content -LiteralPath $helperErrLog -Raw -Encoding UTF8
    if ($helperErrText) { Write-Host '--- dialog helper stderr ---'; Write-Host $helperErrText }
  }
  Write-Host '--- smoke node log ---'
  if (Test-Path -LiteralPath $nodeLog) { Get-Content -LiteralPath $nodeLog -Encoding UTF8 }
  if (Test-Path -LiteralPath $nodeErrLog) {
    $nodeErrText = Get-Content -LiteralPath $nodeErrLog -Raw -Encoding UTF8
    if ($nodeErrText) { Write-Host '--- smoke node stderr ---'; Write-Host $nodeErrText }
  }
}
exit $nodeExit
