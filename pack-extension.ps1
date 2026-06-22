param(
  [switch]$SkipVerify,
  [string]$ChromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ManifestPath = Join-Path $Root "manifest.json"

function New-ExtensionZip {
  param(
    [Parameter(Mandatory = $true)]
    [string]$SourceDir,
    [Parameter(Mandatory = $true)]
    [string]$DestinationPath
  )

  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem

  if (Test-Path -LiteralPath $DestinationPath) {
    Remove-Item -LiteralPath $DestinationPath -Force
  }

  $archive = [System.IO.Compression.ZipFile]::Open($DestinationPath, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    $sourceFullPath = [System.IO.Path]::GetFullPath($SourceDir).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
    foreach ($file in Get-ChildItem -LiteralPath $SourceDir -Recurse -File) {
      $fileFullPath = [System.IO.Path]::GetFullPath($file.FullName)
      $relativePath = $fileFullPath.Substring($sourceFullPath.Length + 1).Replace("\", "/")
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $archive,
        $fileFullPath,
        $relativePath,
        [System.IO.Compression.CompressionLevel]::Optimal
      ) | Out-Null
    }
  } finally {
    $archive.Dispose()
  }
}

if (!(Test-Path -LiteralPath $ManifestPath)) {
  throw "manifest.json not found at $ManifestPath"
}

$Manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
$Version = $Manifest.version
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$Dist = Join-Path $Root "dist"
$PackageName = "test-plugin-$Version-$Stamp"
$PackageDir = Join-Path $Dist $PackageName
$ZipPath = Join-Path $Dist "$PackageName.zip"
$CrxPath = Join-Path $Dist "$PackageName.crx"
$PemPath = Join-Path $Dist "$PackageName.pem"
$StablePemPath = Join-Path $Dist "test-plugin.pem"

New-Item -ItemType Directory -Path $Dist -Force | Out-Null

if (!$SkipVerify) {
  Push-Location $Root
  try {
    npm run verify
  } finally {
    Pop-Location
  }
}

New-Item -ItemType Directory -Path $PackageDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $Root "manifest.json") -Destination $PackageDir

$TargetSrc = Join-Path $PackageDir "src"
New-Item -ItemType Directory -Path $TargetSrc -Force | Out-Null

foreach ($Folder in @("background", "content", "options", "shared")) {
  Copy-Item -LiteralPath (Join-Path $Root "src\$Folder") -Destination $TargetSrc -Recurse
}

New-ExtensionZip -SourceDir $PackageDir -DestinationPath $ZipPath

if (Test-Path -LiteralPath $ChromePath) {
  $PackArgs = @("--pack-extension=$PackageDir")
  if (Test-Path -LiteralPath $StablePemPath) {
    $PackArgs += "--pack-extension-key=$StablePemPath"
  }

  & $ChromePath @PackArgs | Out-Null

  if ((Test-Path -LiteralPath $PemPath) -and !(Test-Path -LiteralPath $StablePemPath)) {
    Copy-Item -LiteralPath $PemPath -Destination $StablePemPath
  }
} else {
  Write-Warning "Chrome executable not found at $ChromePath; skipped .crx packaging."
}

$Output = [PSCustomObject]@{
  PackageDir = $PackageDir
  ZipPath = $ZipPath
  CrxPath = $CrxPath
  PemPath = $PemPath
  StablePemPath = $StablePemPath
  ZipExists = Test-Path -LiteralPath $ZipPath
  CrxExists = Test-Path -LiteralPath $CrxPath
  StablePemExists = Test-Path -LiteralPath $StablePemPath
}

$Output | Format-List
