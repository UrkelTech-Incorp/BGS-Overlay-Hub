# BGS Overlay Hub - Windows media session reader (SMTC).
# Runs under Windows PowerShell 5.1 (the powershell.exe that ships with Windows 10/11).
# Prints one JSON line per second describing every media session (AIMP, Spotify,
# browsers playing SoundCloud, VLC, ...). The hub (Node) reads these lines.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

function Emit($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

  function Await($op, [Type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    $null = $task.Wait(-1)
    $task.Result
  }

  $mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
  $propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
  $streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]
  $mgr = Await ($mgrType::RequestAsync()) $mgrType

  $artSent = @{}   # app -> "title|artist" for which art was already emitted
  $artFirst = @{}  # app|track -> first attempt time
  $artLast = @{}   # app|track -> last attempt time

  function Get-Thumb($props) {
    if ($null -eq $props.Thumbnail) { return $null }
    $stream = Await ($props.Thumbnail.OpenReadAsync()) $streamType
    try {
      $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
      $ms = New-Object System.IO.MemoryStream
      $net.CopyTo($ms)
      return [Convert]::ToBase64String($ms.ToArray())
    } finally { if ($stream) { $stream.Dispose() } }
  }

  while ($true) {
    $out = @()
    $currentApp = $null
    $cur = $mgr.GetCurrentSession()
    if ($cur) { $currentApp = $cur.SourceAppUserModelId }
    foreach ($s in $mgr.GetSessions()) {
      try {
        $app = $s.SourceAppUserModelId
        $props = Await ($s.TryGetMediaPropertiesAsync()) $propsType
        $info = $s.GetPlaybackInfo()
        $tl = $s.GetTimelineProperties()
        $status = [string]$info.PlaybackStatus
        $pos = 0; $dur = 0
        if ($tl) {
          $dur = [int64]($tl.EndTime - $tl.StartTime).TotalMilliseconds
          $pos = [int64]($tl.Position - $tl.StartTime).TotalMilliseconds
          if ($status -eq 'Playing') {
            $age = [int64]([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalMilliseconds
            if ($age -gt 0 -and $age -lt 3600000) { $pos += $age }
          }
          if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
          if ($pos -lt 0) { $pos = 0 }
        }
        $key = "$($props.Title)|$($props.Artist)"
        $art = $null
        # Thumbnail: players often publish it a moment after the title. Keep retrying every second
        # for 15 s after a track change; after that, re-check every 10 s (some apps swap the cover late).
        if ($artSent[$app] -ne $key -and $props.Title) {
          if (-not $artFirst.ContainsKey("$app|$key")) { $artFirst["$app|$key"] = [DateTime]::UtcNow }
          $ageSec = ([DateTime]::UtcNow - $artFirst["$app|$key"]).TotalSeconds
          $due = $ageSec -lt 15 -or ([DateTime]::UtcNow - $artLast["$app|$key"]).TotalSeconds -ge 10 -or -not $artLast.ContainsKey("$app|$key")
          if ($due) {
            $artLast["$app|$key"] = [DateTime]::UtcNow
            try { $art = Get-Thumb $props } catch { $art = $null }
            if ($art) { $artSent[$app] = $key }
          }
        }
        $out += [ordered]@{
          app = $app; status = $status; title = $props.Title; artist = $props.Artist
          album = $props.AlbumTitle; posMs = $pos; durMs = $dur; art = $art
        }
      } catch { }
    }
    Emit ([ordered]@{ current = $currentApp; sessions = @($out) })
    Start-Sleep -Milliseconds 1000
  }
} catch {
  Emit ([ordered]@{ error = $_.Exception.Message })
  exit 1
}
