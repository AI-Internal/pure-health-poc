# Starts/stops the RealtimeVoiceChat server on native Windows.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\start.ps1 start
#   powershell -ExecutionPolicy Bypass -File .\start.ps1 stop
#   powershell -ExecutionPolicy Bypass -File .\start.ps1 restart
#   powershell -ExecutionPolicy Bypass -File .\start.ps1 status

param(
    [Parameter(Position = 0)]
    [ValidateSet("start", "stop", "restart", "status")]
    [string]$Action = ""
)

$RootDir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvDir  = Join-Path $RootDir ".venv"
$CodeDir  = Join-Path $RootDir "code"
$PidFile  = Join-Path $RootDir ".server.pid"
$LogFile  = Join-Path $RootDir "server.log"
$ErrLogFile = Join-Path $RootDir "server.err.log"

function Test-Running {
    if (-not (Test-Path $PidFile)) { return $false }
    $procId = Get-Content $PidFile -ErrorAction SilentlyContinue
    if (-not $procId) { return $false }
    return [bool](Get-Process -Id $procId -ErrorAction SilentlyContinue)
}

function Start-Server {
    if (Test-Running) {
        $procId = Get-Content $PidFile
        Write-Host "Server already running (pid $procId)."
        return
    }

    try {
        Invoke-WebRequest -Uri "http://127.0.0.1:11434/" -UseBasicParsing -TimeoutSec 2 | Out-Null
    } catch {
        Write-Warning "Ollama doesn't seem to be reachable at http://127.0.0.1:11434 - start it with 'ollama serve' if needed."
    }

    $pythonExe = Join-Path $VenvDir "Scripts\python.exe"

    $proc = Start-Process -FilePath $pythonExe `
        -ArgumentList "server.py" `
        -WorkingDirectory $CodeDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $LogFile `
        -RedirectStandardError $ErrLogFile `
        -PassThru

    Set-Content -Path $PidFile -Value $proc.Id
    Write-Host "Server started (pid $($proc.Id)). Logs: $LogFile (and $ErrLogFile for errors)"
    Write-Host "Once it's ready, open http://localhost:8000"
}

function Stop-Server {
    if (-not (Test-Running)) {
        Write-Host "Server is not running."
        Remove-Item $PidFile -ErrorAction SilentlyContinue
        return
    }

    $procId = Get-Content $PidFile
    Stop-Process -Id $procId -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue

    Remove-Item $PidFile -ErrorAction SilentlyContinue
    Write-Host "Server stopped."
}

function Get-Status {
    if (Test-Running) {
        Write-Host "Server is running (pid $(Get-Content $PidFile))."
    } else {
        Write-Host "Server is not running."
    }
}

switch ($Action) {
    "start"   { Start-Server }
    "stop"    { Stop-Server }
    "restart" { Stop-Server; Start-Server }
    "status"  { Get-Status }
    default {
        Write-Host "Usage: .\start.ps1 {start|stop|restart|status}"
        exit 1
    }
}
