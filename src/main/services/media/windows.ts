/**
 * Fragt Windows, was gerade läuft: dieselbe Quelle wie die Anzeige neben der Lautstärke. Damit klappt es mit Spotify,
 * Browsern und fast jedem Player, ohne Anmeldung und ohne Zusatzprogramm.
 *
 * Das Skript läuft dauerhaft und schreibt bei jeder Änderung eine JSON-Zeile. Das Cover steht nur in der ersten, danach „same“. Befehle kommen zeilenweise über stdin.
 * Endet der Launcher, schließt sich stdin und das Skript beendet sich selbst.
 */
export const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($operation, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait(4000)) { throw 'timeout' }
  $task.Result
}
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$manager = Await ($managerType::RequestAsync()) $managerType
$reader = New-Object System.IO.StreamReader ([Console]::OpenStandardInput())
$line = $reader.ReadLineAsync()
$last = ''
$song = ''
$cover = $null
$tries = 0
$sent = ''
while ($true) {
  $session = $null
  try { $session = $manager.GetCurrentSession() } catch {}
  if ($line.IsCompleted) {
    if ($null -eq $line.Result) { exit }
    try {
      switch ($line.Result) {
        'toggle' { $null = $session.TryTogglePlayPauseAsync() }
        'next' { $null = $session.TrySkipNextAsync() }
        'previous' { $null = $session.TrySkipPreviousAsync() }
      }
    } catch {}
    $line = $reader.ReadLineAsync()
  }
  $out = 'null'
  if ($session) {
    try {
      $info = Await ($session.TryGetMediaPropertiesAsync()) $propertiesType
      $time = $session.GetTimelineProperties()
      $playing = [string]$session.GetPlaybackInfo().PlaybackStatus -eq 'Playing'
      if ($info.Title) {
        $key = $info.Title + '|' + $info.Artist
        if ($key -ne $song) { $song = $key; $cover = $null; $tries = 0 }
        if ($null -eq $cover -and $tries -lt 8 -and $info.Thumbnail) {
          $tries++
          try {
            $stream = Await ($info.Thumbnail.OpenReadAsync()) $streamType
            $memory = New-Object System.IO.MemoryStream
            [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream).CopyTo($memory)
            if ($memory.Length -gt 0 -and $memory.Length -lt 3000000) { $cover = [Convert]::ToBase64String($memory.ToArray()) }
          } catch {}
        }
        $position = $time.Position.TotalSeconds
        if ($playing -and $time.LastUpdatedTime.Year -gt 2000) { $position += ([DateTimeOffset]::Now - $time.LastUpdatedTime).TotalSeconds }
        $out = [ordered]@{
          title = [string]$info.Title; artist = [string]$info.Artist; app = [string]$session.SourceAppUserModelId; playing = $playing
          position = [Math]::Round([Math]::Max(0, [Math]::Min($position, $time.EndTime.TotalSeconds))); duration = [Math]::Round($time.EndTime.TotalSeconds)
          cover = $(if ($null -eq $cover) { $null } elseif ($sent -eq $key) { 'same' } else { $cover })
        } | ConvertTo-Json -Compress
        if ($null -ne $cover) { $sent = $key }
      }
    } catch {}
  }
  if ($out -ne $last) { $last = $out; [Console]::Out.WriteLine($out); [Console]::Out.Flush() }
  Start-Sleep -Milliseconds 350
}
`

/** PowerShell nimmt das Skript so ohne Datei und ohne Probleme mit Anführungszeichen. */
export const encodeScript = (script: string): string => Buffer.from(script, 'utf16le').toString('base64')
