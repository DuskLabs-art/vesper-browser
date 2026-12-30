param(
  [string]$OutputDirectory = "release-mac"
)

$ErrorActionPreference = "Stop"
$project = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$output = [System.IO.Path]::GetFullPath((Join-Path $project $OutputDirectory))
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("vesper-mac-" + [guid]::NewGuid().ToString("N"))

Push-Location $project
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Renderer build failed." }
  npm run electron:compile
  if ($LASTEXITCODE -ne 0) { throw "Desktop compilation failed." }
  New-Item -ItemType Directory -Path $stage | Out-Null
  Copy-Item -LiteralPath (Join-Path $project "dist") -Destination $stage -Recurse
  Copy-Item -LiteralPath (Join-Path $project "dist-electron") -Destination $stage -Recurse
  $manifest = Get-Content -Raw (Join-Path $project "package.json") | ConvertFrom-Json
  $cleanManifest = @{
    name = "vesper-browser"
    productName = "Vesper"
    version = $manifest.version
    main = "dist-electron/main.js"
    dependencies = $manifest.dependencies
  }
  $cleanManifest | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8 (Join-Path $stage "package.json")
  Push-Location $stage
  try {
    npm install --omit=dev --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
  } finally { Pop-Location }
  $electronVersion = node -p "require('electron/package.json').version"
  New-Item -ItemType Directory -Path $output -Force | Out-Null
  foreach ($arch in @("arm64", "x64")) {
    $fileName = "electron-v$electronVersion-darwin-$arch.zip"
    $cached = Get-ChildItem (Join-Path $env:LOCALAPPDATA "electron\Cache") -Recurse -Filter $fileName -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cached) { $electronZip = $cached.FullName }
    else {
      $electronZip = Join-Path $stage (".." + [System.IO.Path]::DirectorySeparatorChar + $fileName)
      Invoke-WebRequest -Uri "https://github.com/electron/electron/releases/download/v$electronVersion/$fileName" -OutFile $electronZip
    }
    $archive = Join-Path $output ("Vesper-" + $manifest.version + "-mac-" + $arch + ".zip")
    python (Join-Path $project "scripts/assemble-macos-zip.py") --electron $electronZip --stage $stage --icon (Join-Path $project "build/icon.icns") --output $archive --version $manifest.version
    if ($LASTEXITCODE -ne 0) { throw "macOS archive creation failed." }
  }
  Write-Output "macOS application archives are in $output"
  Write-Output "Clean staging folder: $stage"
} finally { Pop-Location }
