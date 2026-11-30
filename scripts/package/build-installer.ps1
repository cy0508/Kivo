# Compile .dist\Kivo-0.1.0-setup.exe from the staged tree.
#
# makensis is invoked directly as a console program. It is NOT spawned through
# child_process, which is what lets this run where electron-builder cannot:
# everything here is & call + file copies.
#
# Usage: powershell -File scripts/package/build-installer.ps1

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Stage = Join-Path $Root ".dist\Kivo-win64"
$OutFile = Join-Path $Root ".dist\Kivo-0.1.0-setup.exe"
$Makensis = Join-Path $Root ".eb-cache\nsis\makensis.exe"
$Icon = Join-Path $Root "build\icon.ico"
$Nsi = Join-Path $PSScriptRoot "installer.nsi"

if (-not (Test-Path $Makensis)) {
    Write-Error "makensis not found at $Makensis. See scripts/package/README.md for how the NSIS toolchain is unpacked."
    exit 1
}
if (-not (Test-Path $Stage)) {
    Write-Error "staged build not found at $Stage. Run: node scripts/package/stage.mjs"
    exit 1
}
if (-not (Test-Path $Icon)) {
    Write-Error "icon not found at $Icon."
    exit 1
}

# Read with an explicit UTF-8 encoding. Get-Content defaults to the system ANSI
# codepage on Windows PowerShell, which mangles the Chinese strings in
# package.json and makes ConvertFrom-Json fail with an opaque ArgumentException.
$PackageJson = [System.IO.File]::ReadAllText((Join-Path $Root "package.json"), [System.Text.Encoding]::UTF8)
$Version = ($PackageJson | ConvertFrom-Json).version

# Welcome-page side image, 164x314 BMP. Optional: the installer compiles without
# it, and MUI falls back to its default graphic, so a missing file here must not
# break the build.
$Bitmap = Join-Path $Root "build\installer-welcome.bmp"
$BitmapDefine = @()
if (Test-Path $Bitmap) {
    $BitmapDefine = @("/DBITMAPFILE=$Bitmap")
}

Write-Host "== compiling installer with $Makensis"
Write-Host "   version $Version"
Write-Host "   source  $Stage"

# makensis memory-maps the temporary blocks it compresses. Once the staged tree
# grew past ~500 MB (the chat kernel plus its provider tree now ships as real
# node_modules), mapping them out of the per-user Windows temp directory failed
# with "Internal compiler error #12345: error creating mmap the size of ...".
# Keeping the compiler's scratch files inside the project, on the same volume as
# the staged tree, makes the same compile succeed unchanged.
$Scratch = Join-Path $Root ".eb-cache\nsistmp"
New-Item -ItemType Directory -Force -Path $Scratch | Out-Null
$env:TMP = $Scratch
$env:TEMP = $Scratch

# The NSIS script is UTF-8 with BOM. Verify that here rather than letting makensis
# report "Bad text encoding" — the fix is in the file, not in the invocation.
$nsiBytes = [System.IO.File]::ReadAllBytes($Nsi)
if (-not ($nsiBytes[0] -eq 0xEF -and $nsiBytes[1] -eq 0xBB -and $nsiBytes[2] -eq 0xBF)) {
    Write-Host "   installer.nsi has no BOM; adding one (required by 'Unicode true')"
    $text = [System.IO.File]::ReadAllText($Nsi)
    [System.IO.File]::WriteAllText(
        $Nsi,
        $text,
        (New-Object System.Text.UTF8Encoding($true))
    )
}

& $Makensis `
    /V2 `
    "/DVERSION=$Version" `
    "/DSRCDIR=$Stage" `
    "/DOUTFILE=$OutFile" `
    "/DICONFILE=$Icon" `
    @BitmapDefine `
    $Nsi

if ($LASTEXITCODE -ne 0) {
    Write-Error "makensis failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

if (-not (Test-Path $OutFile)) {
    Write-Error "makensis reported success but $OutFile does not exist"
    exit 1
}

$size = [math]::Round((Get-Item $OutFile).Length / 1MB, 1)
Write-Host "== built $OutFile ($size MB)"
