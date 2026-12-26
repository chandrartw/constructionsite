# Small local web server for the game, started by Play.bat. Only this computer can reach it.
param([int]$Port = 8000, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\', '/')
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.png' = 'image/png'; '.bin' = 'application/octet-stream'; '.webp' = 'image/webp'; '.woff2' = 'font/woff2'; '.txt' = 'text/plain; charset=utf-8' }

function Open-Game([string]$url) { if (-not $NoBrowser) { try { Start-Process $url } catch { Write-Host "  Open $url in your browser." } } }
function Test-Running([string]$url) {
  try { $c = New-Object Net.WebClient; $c.Proxy = $null; return $c.DownloadString($url).Contains('Ridgeline Works') } catch { return $false }
}

# The port stays the same whenever possible: the browser keeps saved games per address.
$listener = $null
foreach ($p in $Port..($Port + 9)) {
  $url = "http://localhost:$p/"
  $try = New-Object Net.HttpListener
  $try.Prefixes.Add($url)
  try { $try.Start(); $listener = $try; break } catch {
    if (Test-Running $url) { Write-Host "  The game is already running at $url"; Open-Game $url; exit 0 }
  }
}
if (-not $listener) { Write-Host "  No free port between $Port and $($Port + 9)."; exit 1 }

Write-Host ''
Write-Host "  Ridgeline Works is running at $url"
Write-Host '  Keep this window open while you play. Close it to stop.'
Write-Host ''
Open-Game $url

try {
  while ($listener.IsListening) {
    # wait in short steps so that Ctrl+C works
    $task = $listener.GetContextAsync()
    while (-not $task.AsyncWaitHandle.WaitOne(250)) { }
    $ctx = $task.GetAwaiter().GetResult()
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($rel -eq '') { $rel = 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
      $inside = $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
      if ($inside -and [IO.File]::Exists($file)) {
        $type = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]
        if (-not $type) { $type = 'application/octet-stream' }
        $bytes = [IO.File]::ReadAllBytes($file)
        $res.ContentType = $type
        $res.Headers.Add('Cache-Control', 'no-cache')
        $res.ContentLength64 = $bytes.Length
        if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
      } else { $res.StatusCode = 404 }
    } catch { } # the browser closed the connection, or sent a bad address
    finally { try { $res.Close() } catch { } }
  }
} finally { $listener.Close() }
