# Runs the whole CenturyCash app on Windows in one terminal.
# Stop with Ctrl+C. Your local trial data is kept in .local-data.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$web = Join-Path $root 'web'

if (-not (Test-Path (Join-Path $root '.env'))) {
  Write-Host 'First copy .env.example to .env and set ADMIN_PASSWORD.' -ForegroundColor Red
  exit 1
}

# Prefer JDK 25 if present (required by latest firebase-tools).
$jdk25 = Get-ChildItem 'C:\Program Files\Eclipse Adoptium\jdk-25*' -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  Select-Object -First 1
if ($jdk25) {
  $env:JAVA_HOME = $jdk25.FullName
  $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
}

$fbConfig = Get-Content (Join-Path $root 'firebase.json') -Raw | ConvertFrom-Json
$authPort = [int]$fbConfig.emulators.auth.port
$firestorePort = [int]$fbConfig.emulators.firestore.port

function Test-Port([int]$port) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $port)
    $client.Close()
    return $true
  } catch {
    return $false
  }
}

$firebase = $null
$api = $null
$frontend = $null

try {
  Write-Host "Starting Firebase emulators (auth:$authPort, firestore:$firestorePort)..." -ForegroundColor Cyan
  $firebase = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', 'firebase emulators:start --project demo-hisab --import .local-data --export-on-exit .local-data' `
    -WorkingDirectory $root -NoNewWindow -PassThru

  while (-not ((Test-Port $authPort) -and (Test-Port $firestorePort))) {
    if ($firebase.HasExited) {
      Write-Host 'Firebase emulators stopped before becoming ready.' -ForegroundColor Red
      exit 1
    }
    Start-Sleep -Milliseconds 500
  }

  Write-Host 'Setting up admin login...' -ForegroundColor Cyan
  Push-Location $web
  try {
    & npm run -s set-admin
  } finally {
    Pop-Location
  }

  Write-Host 'Starting API and frontend...' -ForegroundColor Cyan
  $api = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', 'npm run api' `
    -WorkingDirectory $web -NoNewWindow -PassThru

  $frontend = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', 'npm run dev -- --strictPort' `
    -WorkingDirectory $web -NoNewWindow -PassThru

  Write-Host ''
  Write-Host 'CenturyCash is running at http://localhost:5173' -ForegroundColor Green
  Write-Host 'Press Ctrl+C to stop everything.' -ForegroundColor Gray
  Write-Host ''

  while (-not $firebase.HasExited -and -not $api.HasExited -and -not $frontend.HasExited) {
    Start-Sleep -Seconds 1
  }
} finally {
  foreach ($proc in @($frontend, $api)) {
    if ($proc -and -not $proc.HasExited) {
      cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1" | Out-Null
    }
  }
  if ($firebase -and -not $firebase.HasExited) {
    # Give Firebase a moment to export .local-data on Ctrl+C before force-stopping.
    if (-not $firebase.WaitForExit(8000)) {
      cmd.exe /c "taskkill /PID $($firebase.Id) /T /F >nul 2>&1" | Out-Null
    }
  }
}
