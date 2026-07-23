# Sets up everything needed to run this project on native Windows (PowerShell):
#   - Python venv + all pip requirements
#   - Pre-trusts the silero-vad torch.hub repo so first run doesn't hang on
#     an interactive y/N prompt with no terminal attached
#   - Optionally pulls the configured Ollama model
#
# Note: PyAudio ships prebuilt wheels for Windows, so unlike macOS/Linux there's
# no PortAudio system library to install first.
#
# Usage: powershell -ExecutionPolicy Bypass -File .\setup.ps1
# Safe to re-run; each step skips itself if already done.

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvDir = Join-Path $RootDir ".venv"

function Log($msg)  { Write-Host "==> $msg" }
function Warn($msg) { Write-Warning $msg }

# ---------------------------------------------------------------------------
# 1. Python virtual environment
# ---------------------------------------------------------------------------
$PythonCmd = if (Get-Command py -ErrorAction SilentlyContinue) { "py" } else { "python" }

if (-not (Test-Path $VenvDir)) {
    Log "Creating virtual environment at $VenvDir"
    & $PythonCmd -m venv $VenvDir
} else {
    Log "Virtual environment already exists, reusing it"
}

$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
& $VenvPython -m pip install --upgrade pip | Out-Null

# ---------------------------------------------------------------------------
# 2. Python dependencies
# ---------------------------------------------------------------------------
Log "Installing Python dependencies (this pulls torch, whisper, TTS engines - takes a while)"
& $VenvPython -m pip install -r (Join-Path $RootDir "requirements.txt")
if ($LASTEXITCODE -ne 0) {
    Warn "pip install failed. If PyAudio failed to build, make sure you're on a Python version (3.10-3.12 recommended) that has a prebuilt PyAudio wheel, or install 'Microsoft C++ Build Tools' and retry."
    exit 1
}

# ---------------------------------------------------------------------------
# 3. Pre-trust the silero-vad torch.hub repo
# ---------------------------------------------------------------------------
# Newer torch versions interactively ask to confirm trusting a new torch.hub
# repo the first time it's downloaded. There's no stdin when this runs as a
# background server process, so it hangs forever waiting for input unless
# we pre-approve it here.
Log "Pre-trusting the silero-vad torch.hub repo (avoids a first-run hang)"
$pyScript = @'
import os
import torch.hub as hub

hub_dir = hub.get_dir()
os.makedirs(hub_dir, exist_ok=True)
trusted_list = os.path.join(hub_dir, "trusted_list")
entry = "snakers4_silero-vad"

existing = set()
if os.path.exists(trusted_list):
    with open(trusted_list) as f:
        existing = {line.strip() for line in f}

if entry not in existing:
    with open(trusted_list, "a") as f:
        f.write(entry + "\n")
'@
$pyScript | & $VenvPython -

# ---------------------------------------------------------------------------
# 4. Ollama model (optional - only if Ollama is installed)
# ---------------------------------------------------------------------------
$serverPy = Join-Path $RootDir "code\server.py"
$modelLine = Select-String -Path $serverPy -Pattern '^LLM_START_MODEL' | Select-Object -First 1
$configuredModel = if ($modelLine) { ($modelLine.Line -replace '.*"(.*)".*', '$1') } else { $null }

if (Get-Command ollama -ErrorAction SilentlyContinue) {
    if ($configuredModel) {
        $haveModel = (& ollama list 2>$null) -match [regex]::Escape($configuredModel)
        if ($haveModel) {
            Log "Ollama model '$configuredModel' already present"
        } else {
            Log "Pulling configured Ollama model: $configuredModel"
            & ollama pull $configuredModel
            if ($LASTEXITCODE -ne 0) {
                Warn "Failed to pull '$configuredModel' - pull it manually or change LLM_START_MODEL in code\server.py"
            }
        }
    }
} else {
    Warn "Ollama not found on PATH. Install it from https://ollama.com and pull '$configuredModel', or switch LLM_START_PROVIDER/LLM_START_MODEL in code\server.py to use OpenAI instead."
}

Log "Setup complete. Start the app with: .\start.ps1 start"
