# Downloads a portable Node.js (LTS) into ..\runtime so the hub runs without installing anything.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent $PSScriptRoot
$rt = Join-Path $root 'runtime'
New-Item -ItemType Directory -Force -Path $rt | Out-Null
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }
try {
  $idx = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
  $ver = ($idx | Where-Object { $_.lts } | Select-Object -First 1).version
  if (-not $ver) { $ver = 'v22.11.0' }
  $name = "node-$ver-$arch"
  $zip = Join-Path $env:TEMP "$name.zip"
  Write-Host "Downloading $name ..."
  Invoke-WebRequest "https://nodejs.org/dist/$ver/$name.zip" -OutFile $zip -UseBasicParsing
  $tmp = Join-Path $env:TEMP "$name-x"
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip -DestinationPath $tmp -Force
  Copy-Item (Join-Path $tmp "$name\node.exe") (Join-Path $rt 'node.exe') -Force
  Remove-Item $zip -Force; Remove-Item $tmp -Recurse -Force
  Write-Host 'Done.'
} catch {
  Write-Host "Download failed: $($_.Exception.Message)"
  exit 1
}
