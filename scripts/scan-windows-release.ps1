param([string]$Directory = 'release')
$ErrorActionPreference = 'Stop'
if (-not (Get-Command Start-MpScan -ErrorAction SilentlyContinue)) {
  throw 'Microsoft Defender PowerShell tools are required for the release scan.'
}
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$files = @(
  (Join-Path $Directory "Vesper-Setup-$version.exe"),
  (Join-Path $Directory "Vesper $version.exe")
)
$started = Get-Date
foreach ($file in $files) {
  $resolved = (Resolve-Path -LiteralPath $file).Path
  Write-Output "Scanning $resolved with Microsoft Defender"
  Start-MpScan -ScanType CustomScan -ScanPath $resolved
}
$detections = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object { $_.InitialDetectionTime -ge $started })
if ($detections.Count -gt 0) {
  throw 'Defender reported a detection during the release scan. Review it before publishing.'
}
foreach ($file in $files) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Scanned file is missing: $file" }
}
Write-Output 'Defender scan completed with no new detections reported.'
