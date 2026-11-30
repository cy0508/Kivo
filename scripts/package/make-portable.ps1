# Pack .dist\Kivo-win64 into .dist\Kivo-0.1.0-win64.zip.
#
# Uses bsdtar (shipped as C:\Windows\system32\tar.exe) instead of Compress-Archive:
# Compress-Archive builds the whole archive in memory and is very slow on ~400 MB of
# many-small-file input, and it has a 2 GB ceiling. bsdtar streams and is an order of
# magnitude faster here.
#
# Usage: powershell -File scripts/package/make-portable.ps1

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Stage = Join-Path $Root ".dist\Kivo-win64"
$Zip = Join-Path $Root ".dist\Kivo-0.1.0-win64.zip"
$Tar = Join-Path $env:SystemRoot "system32\tar.exe"

if (-not (Test-Path $Stage)) {
    Write-Error "staged build not found at $Stage. Run: node scripts/package/stage.mjs"
    exit 1
}
if (-not (Test-Path $Tar)) {
    Write-Error "bsdtar not found at $Tar"
    exit 1
}
if (Test-Path $Zip) {
    Remove-Item $Zip -Force
}

Write-Host "== packing $Stage"
# -a --format=zip makes tar pick the zip container from the output extension.
# Paths are relative and the CWD is .dist, so the archive holds a single
# top-level Kivo-win64 folder that extracts cleanly anywhere.
Push-Location (Join-Path $Root ".dist")
try {
    & $Tar -a -c -f $Zip "Kivo-win64"
    if ($LASTEXITCODE -ne 0) {
        Write-Error "tar failed with exit code $LASTEXITCODE"
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}

if (-not (Test-Path $Zip)) {
    Write-Error "tar reported success but $Zip does not exist"
    exit 1
}

$size = [math]::Round((Get-Item $Zip).Length / 1MB, 1)
Write-Host "== built $Zip ($size MB)"
