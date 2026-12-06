# Publish: bump version -> git commit -> push (GitHub Pages updates in about 1 minute)
# Usage: powershell -ExecutionPolicy Bypass -File release.ps1 -Message "what changed"
param([string]$Message = "update")

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$ver = Get-Date -Format 'yyyy-MM-dd.HHmm'

$vf = Join-Path $PSScriptRoot 'js\version.js'
$txt = [IO.File]::ReadAllText($vf, $utf8) -replace "TRIP_APP_VERSION = '[^']*'", "TRIP_APP_VERSION = '$ver'"
[IO.File]::WriteAllText($vf, $txt, $utf8)

$hf = Join-Path $PSScriptRoot 'index.html'
$html = [IO.File]::ReadAllText($hf, $utf8) -replace '\?v=[0-9A-Za-z.\-]+', "?v=$ver"
[IO.File]::WriteAllText($hf, $html, $utf8)

$sw = Join-Path $PSScriptRoot 'sw.js'
$s = [IO.File]::ReadAllText($sw, $utf8) -replace "const CACHE = '[^']*'", "const CACHE = 'trip-$ver'"
[IO.File]::WriteAllText($sw, $s, $utf8)
Write-Host "version $ver"

$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git -and (Test-Path 'C:\Program Files\Git\cmd\git.exe')) { $git = 'C:\Program Files\Git\cmd\git.exe' }
if (-not $git) { Write-Host 'git not found'; exit 1 }
& $git add -A
& $git commit -m "$ver $Message"
if ($LASTEXITCODE -ne 0) { Write-Host 'commit failed'; exit 1 }
& $git push -u origin main
if ($LASTEXITCODE -ne 0) { Write-Host 'push failed (if login is needed, run this script in a terminal)'; exit 1 }
Write-Host 'Pushed. Site updates in about 1 minute.'
