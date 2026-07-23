#!/usr/bin/env bash
# Sets up everything needed to run this project on macOS or Linux:
#   - Python venv + all pip requirements
#   - PortAudio (native dependency for PyAudio), via the system package
#     manager if possible, or built from source into a local, self-contained
#     prefix if not (no sudo / no Homebrew write access required)
#   - Pre-trusts the silero-vad torch.hub repo so first run doesn't hang on
#     an interactive y/N prompt with no terminal attached
#   - Optionally pulls the configured Ollama model
#
# Safe to re-run; each step skips itself if already done.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="$ROOT_DIR/.venv"
LOCAL_PREFIX="$ROOT_DIR/.local"
OS="$(uname -s)"

log()  { echo "==> $*"; }
warn() { echo "WARNING: $*" >&2; }

# ---------------------------------------------------------------------------
# 1. Python virtual environment
# ---------------------------------------------------------------------------
if [[ ! -d "$VENV_DIR" ]]; then
  log "Creating virtual environment at $VENV_DIR"
  python3 -m venv "$VENV_DIR"
else
  log "Virtual environment already exists, reusing it"
fi
# shellcheck disable=SC1091
source "$VENV_DIR/bin/activate"
python -m pip install --upgrade pip >/dev/null

# ---------------------------------------------------------------------------
# 2. PortAudio (needed to build PyAudio)
# ---------------------------------------------------------------------------
have_portaudio() {
  pkg-config --exists portaudio-2.0 2>/dev/null || [[ -f "$LOCAL_PREFIX/include/portaudio.h" ]]
}

install_portaudio_from_source() {
  log "Building PortAudio from source into $LOCAL_PREFIX (no system changes needed)"

  for tool in make cc; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      warn "'$tool' not found. Install build tools first:"
      if [[ "$OS" == "Darwin" ]]; then
        warn "  xcode-select --install"
      else
        warn "  sudo apt-get install -y build-essential   # Debian/Ubuntu"
        warn "  sudo dnf groupinstall -y 'Development Tools'   # Fedora"
      fi
      exit 1
    fi
  done

  local build_dir
  build_dir="$(mktemp -d)"
  curl -sL -o "$build_dir/portaudio.tgz" http://files.portaudio.com/archives/pa_stable_v190700_20210406.tgz
  tar xzf "$build_dir/portaudio.tgz" -C "$build_dir"

  pushd "$build_dir/portaudio" >/dev/null
  ./configure --prefix="$LOCAL_PREFIX" --enable-shared --disable-static >/dev/null

  # The bundled Makefile passes -Werror, which trips over warnings that
  # modern compilers emit on this ~2021 codebase. Strip it; it's not load-bearing here.
  sed -i.bak 's/ -Werror / /' Makefile

  make -j"$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)" >/dev/null
  make install >/dev/null

  # pa_mac_core.h is a public header PyAudio needs on macOS but that
  # PortAudio's own `make install` doesn't ship — copy it manually.
  if [[ "$OS" == "Darwin" ]]; then
    cp include/pa_mac_core.h "$LOCAL_PREFIX/include/"
  fi
  popd >/dev/null
  rm -rf "$build_dir"
}

if have_portaudio; then
  log "PortAudio already available via system pkg-config"
elif [[ "$OS" == "Darwin" ]] && command -v brew >/dev/null 2>&1 && brew install portaudio 2>/dev/null; then
  log "Installed PortAudio via Homebrew"
elif [[ "$OS" == "Linux" ]] && command -v apt-get >/dev/null 2>&1 && sudo apt-get install -y portaudio19-dev 2>/dev/null; then
  log "Installed PortAudio via apt"
elif [[ "$OS" == "Linux" ]] && command -v dnf >/dev/null 2>&1 && sudo dnf install -y portaudio-devel 2>/dev/null; then
  log "Installed PortAudio via dnf"
else
  warn "Could not install PortAudio via a system package manager (no permission, no matching manager, or offline sudo prompt declined)."
  install_portaudio_from_source
fi

# ---------------------------------------------------------------------------
# 3. Python dependencies (PyAudio needs the CFLAGS/LDFLAGS if we built locally)
# ---------------------------------------------------------------------------
if [[ -d "$LOCAL_PREFIX/include" ]]; then
  export CFLAGS="-I$LOCAL_PREFIX/include ${CFLAGS:-}"
  export LDFLAGS="-L$LOCAL_PREFIX/lib ${LDFLAGS:-}"
fi

log "Installing Python dependencies (this pulls torch, whisper, TTS engines — takes a while)"
pip install -r "$ROOT_DIR/requirements.txt"

# ---------------------------------------------------------------------------
# 4. Pre-trust the silero-vad torch.hub repo
# ---------------------------------------------------------------------------
# Newer torch versions interactively ask to confirm trusting a new torch.hub
# repo the first time it's downloaded. There's no stdin when this runs as a
# background server process, so it hangs forever waiting for input unless
# we pre-approve it here.
log "Pre-trusting the silero-vad torch.hub repo (avoids a first-run hang)"
python3 - <<'PYEOF'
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
PYEOF

# ---------------------------------------------------------------------------
# 5. Ollama model (optional — only if Ollama is installed)
# ---------------------------------------------------------------------------
CONFIGURED_MODEL="$(grep -m1 '^LLM_START_MODEL' "$ROOT_DIR/code/server.py" | sed -E 's/.*"(.*)".*/\1/')"

if command -v ollama >/dev/null 2>&1; then
  if ollama list 2>/dev/null | grep -q "^${CONFIGURED_MODEL}"; then
    log "Ollama model '$CONFIGURED_MODEL' already present"
  else
    log "Pulling configured Ollama model: $CONFIGURED_MODEL"
    ollama pull "$CONFIGURED_MODEL" || warn "Failed to pull '$CONFIGURED_MODEL' — pull it manually or change LLM_START_MODEL in code/server.py"
  fi
else
  warn "Ollama not found on PATH. Install it from https://ollama.com and pull '$CONFIGURED_MODEL', or switch LLM_START_PROVIDER/LLM_START_MODEL in code/server.py to use OpenAI instead."
fi

log "Setup complete. Start the app with: ./start.sh start"
