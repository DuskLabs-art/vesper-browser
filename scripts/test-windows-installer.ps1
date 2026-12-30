$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or -not $env:RUNNER_TEMP) {
  throw 'This installer test only runs on a disposable GitHub Actions runner.'
}
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$installer = (Resolve-Path "release/Vesper-Setup-$version.exe").Path
$installDir = Join-Path $env:RUNNER_TEMP 'VesperInstallSmoke'
if (Test-Path -LiteralPath $installDir) { throw 'Test install directory already exists.' }
$process = Start-Process -FilePath $installer -ArgumentList "/S /D=$installDir" -Wait -PassThru
if ($process.ExitCode -ne 0) { throw "Installer failed with exit code $($process.ExitCode)." }
$exe = Join-Path $installDir 'Vesper.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Installed executable missing.' }
if (-not (Test-Path (Join-Path $env:APPDATA 'Vesper Setup/fresh-install'))) {
  throw 'Fresh install setup marker missing.'
}
& node scripts/smoke-packaged.mjs $exe --allow-setup-marker
if ($LASTEXITCODE -ne 0) { throw 'Installed first-run smoke test failed.' }
