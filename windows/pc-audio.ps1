# BGS Overlay Hub - PC system-audio spectrum (WASAPI loopback).
# Runs under Windows PowerShell 5.1 (the powershell.exe that ships with Windows 10/11). Needs nothing installed:
# it compiles windows\pc-audio.cs with the C# compiler built into Windows (Add-Type, takes ~1-2 s once at start),
# captures whatever the default output device plays (Spotify, AIMP, browser, games...) and prints JSON lines
# (status + 128-bin FFT frames, ~40 per second) that the hub reads. Nothing is recorded or saved; audio never leaves your PC.
# Started by the hub; to try it by hand:  powershell -NoProfile -ExecutionPolicy Bypass -File windows\pc-audio.ps1
param([double]$Fps = 40, [int]$HubPid = 0)
$ErrorActionPreference = 'Stop'

function Emit($state, $message) {
  $m = ($message -replace '[\\"]', ' ') -replace '[\r\n]+', ' '
  [Console]::Out.WriteLine('{"type":"status","state":"' + $state + '","message":"' + $m + '"}')
  [Console]::Out.Flush()
}

try {
  $src = Join-Path $PSScriptRoot 'pc-audio.cs'
  if (-not (Test-Path $src)) { throw "pc-audio.cs is missing next to pc-audio.ps1 ($src)" }
  Add-Type -TypeDefinition ([System.IO.File]::ReadAllText($src)) -Language CSharp
  [BgsPcAudio.Runner]::Run($Fps, $HubPid)
} catch {
  Emit 'error' ('PC audio helper failed: ' + $_.Exception.Message)
  exit 1
}
