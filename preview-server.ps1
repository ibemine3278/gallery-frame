param(
  [int]$Port = 8484,
  [switch]$OpenBrowser
)

$Root = Join-Path $PSScriptRoot "www"
$LocalUrl = "http://127.0.0.1:$Port/"

# Detect WiFi / LAN IPv4 addresses so the user can open Gallery Frame directly on their phone
$LanIPs = @()
try {
  $LanIPs = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
    Where-Object {
      $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and
      -not [System.Net.IPAddress]::IsLoopback($_) -and
      $_.IPAddressToString -notlike "169.254.*"
    } |
    ForEach-Object { $_.IPAddressToString } |
    Select-Object -Unique
} catch {}

$MimeMap = @{
  ".html"        = "text/html; charset=utf-8"
  ".css"         = "text/css; charset=utf-8"
  ".js"          = "application/javascript; charset=utf-8"
  ".json"        = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
  ".svg"         = "image/svg+xml"
  ".png"         = "image/png"
  ".jpg"         = "image/jpeg"
  ".jpeg"        = "image/jpeg"
  ".webp"        = "image/webp"
  ".mp4"         = "video/mp4"
  ".webm"        = "video/webm"
  ".ico"         = "image/x-icon"
}

$Endpoint = New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any, $Port)
$Server = New-Object System.Net.Sockets.TcpListener($Endpoint)
$Server.Start()

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  Gallery Frame - Local & HP WiFi Preview Server" -ForegroundColor Green
Write-Host "  Di Laptop : $LocalUrl" -ForegroundColor Yellow
if ($LanIPs.Count -gt 0) {
  foreach ($ip in $LanIPs) {
    Write-Host "  Di HP (WiFi sama) : http://${ip}:$Port/" -ForegroundColor Magenta
  }
} else {
  Write-Host "  Di HP : Pastikan laptop & HP terhubung WiFi yang sama" -ForegroundColor Gray
}
Write-Host "  Jika muncul jendela Windows Firewall, klik 'Allow'." -ForegroundColor Gray
Write-Host "  Tekan Ctrl+C atau tutup jendela untuk berhenti." -ForegroundColor Gray
Write-Host "=====================================================" -ForegroundColor Cyan

if ($OpenBrowser) {
  Start-Process $LocalUrl
}

try {
  while ($true) {
    $Client = $Server.AcceptTcpClient()
    try {
      $Stream = $Client.GetStream()
      $Stream.ReadTimeout = 3000
      $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $RequestLine = $Reader.ReadLine()
      if (-not [string]::IsNullOrEmpty($RequestLine)) {
        while ($true) {
          $HeaderLine = $Reader.ReadLine()
          if ([string]::IsNullOrEmpty($HeaderLine)) { break }
        }
        $Parts = $RequestLine.Split(' ')
        $RawUrl = if ($Parts.Length -ge 2) { $Parts[1].Split('?')[0] } else { "/" }
        $RelPath = [Uri]::UnescapeDataString($RawUrl.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }
        $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root ($RelPath -replace '/', '\')))

        if ($FullPath.StartsWith([System.IO.Path]::GetFullPath($Root), [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $FullPath) -and -not (Get-Item $FullPath).PSIsContainer) {
          $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
          $Mime = if ($MimeMap.ContainsKey($Ext)) { $MimeMap[$Ext] } else { "application/octet-stream" }
          $Body = [System.IO.File]::ReadAllBytes($FullPath)
          $Header = "HTTP/1.1 200 OK`r`nContent-Type: $Mime`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
          $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
          $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
          $Stream.Write($Body, 0, $Body.Length)
        } else {
          $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
          $Header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($NotFound.Length)`r`nConnection: close`r`n`r`n"
          $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
          $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
          $Stream.Write($NotFound, 0, $NotFound.Length)
        }
        $Stream.Flush()
      }
    } catch {
    } finally {
      $Client.Close()
    }
  }
} finally {
  $Server.Stop()
}
