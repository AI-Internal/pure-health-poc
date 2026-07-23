# Real-Time AI Voice Chat 🎤💬🧠🔊

**Have a natural, spoken conversation with an AI!**

This project lets you talk to a Large Language Model (LLM) using just your voice, and hear it talk back in near real-time — entirely with local, open-source models (Ollama + Whisper + Kokoro/Coqui/Orpheus TTS). No cloud API required by default.

This fork is configured out of the box as a **health insurance customer support voice agent** (see `code/system_prompt.txt`), but everything — persona, voice, LLM model/provider, background ambience — is easily swappable. See [Configuration](#configuration-).

## What's Under the Hood?

A client-server system built for low-latency, interruptible voice interaction:

1.  🎙️ **Capture:** Your voice is captured by your browser.
2.  ➡️ **Stream:** Audio chunks are streamed via WebSockets to a Python backend.
3.  ✍️ **Transcribe:** `RealtimeSTT` (Whisper) rapidly converts your speech to text.
4.  🤔 **Think:** The text is sent to an LLM (Ollama by default, OpenAI also supported) for processing.
5.  🗣️ **Synthesize:** The AI's text response is turned back into speech using `RealtimeTTS`.
6.  ⬅️ **Return:** The generated audio is streamed back to your browser for playback.
7.  🔄 **Interrupt:** Jump in anytime — the system handles interruptions gracefully.

## Key Features ✨

*   **Fluid Conversation:** Speak and listen, just like a real call — the assistant greets you first and drives the conversation rather than just answering questions.
*   **Real-Time Feedback:** See partial transcriptions and AI responses as they happen.
*   **Low Latency Focus:** Optimized architecture using audio chunk streaming; runs comfortably on CPU/Apple Silicon, no GPU required.
*   **Smart Turn-Taking:** Dynamic silence detection (`turndetect.py`) adapts to the conversation pace — tunable live via the Fast/Slow slider in the UI.
*   **Flexible AI Brains:** Pluggable LLM backends (Ollama default, OpenAI support via `llm_module.py`).
*   **Customizable Voices:** Choose from different Text-to-Speech engines (Kokoro, Coqui, Orpheus via `audio_module.py`).
*   **Background Ambience:** Optional looping ambient audio bed (`code/static/callcenter_bg.wav`) mixed quietly into the call for a more lively feel.
*   **Web Interface:** Clean and simple UI using Vanilla JS and the Web Audio API.
*   **Runs Everywhere:** Native setup scripts for macOS, Linux, and Windows — no Docker or GPU required (though both are supported).

## Technology Stack 🛠️

*   **Backend:** Python 3.10–3.12, FastAPI
*   **Frontend:** HTML, CSS, JavaScript (Vanilla JS, Web Audio API, AudioWorklets)
*   **Communication:** WebSockets
*   **Core AI/ML Libraries:**
    *   `RealtimeSTT` (Speech-to-Text, Whisper-based)
    *   `RealtimeTTS` (Text-to-Speech: Kokoro / Coqui / Orpheus)
    *   `transformers` (Turn detection, Tokenization)
    *   `torch` / `torchaudio` (ML Framework — CPU, CUDA, and Apple Silicon/MPS all supported)
    *   `ollama` / `openai` (LLM Clients)
*   **Audio Processing:** `numpy`, `scipy`

---

## Prerequisites 🏊‍♀️

*   **Python 3.10–3.12** (3.13+ isn't supported yet by some ML dependencies).
*   **Ollama** (recommended, default backend) — install from [ollama.com](https://ollama.com) and make sure it's running (`ollama serve`, or just open the Ollama app). Alternatively, use the OpenAI backend by setting `OPENAI_API_KEY` and switching `LLM_START_PROVIDER` in `code/server.py`.
*   **GPU is optional.** A CUDA GPU speeds things up, but this has been tested running entirely on CPU (Linux) and Apple Silicon (MPS) with response latency well under a second.
*   **macOS/Linux only:** a C compiler (`Xcode Command Line Tools` on macOS, `build-essential` on Linux) — only needed if PyAudio has to be compiled from source, which `setup.sh` handles automatically.
*   **Windows:** nothing extra — PyAudio ships a prebuilt wheel, no compiler needed.

---

## Quick Start ⚙️

### macOS / Linux

```bash
git clone https://github.com/KoljaB/RealtimeVoiceChat.git
cd RealtimeVoiceChat
./setup.sh          # creates .venv, installs everything, handles PortAudio automatically
./start.sh start    # launches the server in the background
```

Then open **http://localhost:8000**, click **Start**, allow microphone access, and talk.

Managing the server:
```bash
./start.sh status    # is it running?
./start.sh stop      # stop it
./start.sh restart   # restart (e.g. after changing config)
```
Logs are written to `server.log`.

### Windows (native, PowerShell)

```powershell
git clone https://github.com/KoljaB/RealtimeVoiceChat.git
cd RealtimeVoiceChat
powershell -ExecutionPolicy Bypass -File .\setup.ps1
powershell -ExecutionPolicy Bypass -File .\start.ps1 start
```

Then open **http://localhost:8000**, click **Start**, allow microphone access, and talk.

Managing the server:
```powershell
.\start.ps1 status
.\start.ps1 stop
.\start.ps1 restart
```
Logs are written to `server.log` (and `server.err.log` for errors/tracebacks).

> Prefer Docker or WSL instead? See [Alternative Setups](#alternative-setups) below — the original Docker/`install.bat` flow from upstream still works.

---

## Configuration 🔧

Restart the server (`./start.sh restart` / `.\start.ps1 restart`) after changing any of these.

*   **Persona / system prompt (`code/system_prompt.txt`):**
    Plain text, loaded fresh on each restart. This is the single biggest lever for how the assistant behaves — tone, what it will/won't do, how it recovers from misheard audio, etc.
*   **LLM backend & model (`code/server.py`):**
    Set `LLM_START_PROVIDER` (`"ollama"` or `"openai"`) and `LLM_START_MODEL` (e.g. `"llama3.1:8b"` for Ollama, or an OpenAI model name). Make sure the model is pulled (`ollama pull <model>`) or that `OPENAI_API_KEY` is set.
*   **TTS engine & voice (`code/server.py`, `code/audio_module.py`):**
    Set `TTS_START_ENGINE` in `server.py` to `"kokoro"` (default, fast, no GPU needed), `"coqui"`, or `"orpheus"`. Voice, speaking speed (`default_speed`/`speed`), and other engine-specific tuning live in `AudioProcessor.__init__` in `audio_module.py`.
*   **Turn-taking / response timing (`code/turndetect.py`, or live in the UI):**
    The Fast↔Slow slider in the browser UI adjusts pause tolerance live, no restart needed. The server-side default (`speed_factor` in `TurnDetection.__init__`) sets how patient it is before assuming you've finished talking.
*   **Background ambience (`code/static/app.js`):**
    Controlled by `BG_AMBIENCE_VOLUME` near the top of `app.js` (0 = off). Swap `code/static/callcenter_bg.wav` for a different loop if you want a different ambience.
*   **STT settings (`code/transcribe.py`):**
    `DEFAULT_RECORDER_CONFIG` controls the Whisper model, language, silence thresholds, etc. Wake-word detection (`pvporcupine`) is disabled by default (`wake_words: ""`) — it's not needed since audio streams continuously from the browser, and its native binary isn't available for every platform/architecture anyway.
*   **SSL/HTTPS (`code/server.py`):**
    Set `USE_SSL = True` and provide `SSL_CERT_PATH`/`SSL_KEY_PATH` if you need HTTPS (e.g. for a mic permission prompt on a non-localhost address).

---

## Troubleshooting 🩹

*   **First run hangs forever with no error, right around STT/VAD initialization.**
    A newer `torch` asks an interactive yes/no question the first time it downloads the `silero-vad` model from `torch.hub`, and there's no terminal input available when running as a background server — so it hangs waiting forever. `setup.sh`/`setup.ps1` pre-approve this automatically; if you skipped setup or it's still happening, run the "Pre-trust the silero-vad torch.hub repo" step from `setup.sh` manually, or just answer `y` once if you're running `python server.py` directly in a terminal.
*   **`pip install` fails building PyAudio (macOS/Linux).**
    PyAudio needs the PortAudio system library. `setup.sh` handles this automatically — it tries your system package manager first (Homebrew/apt/dnf), and if that's unavailable or unwritable (e.g. a shared/managed machine), it builds PortAudio from source into a local, self-contained `.local/` folder that doesn't touch system directories or need `sudo`.
*   **Slow responses / high CPU.**
    Everything runs fine on CPU, but a CUDA GPU (or Apple Silicon MPS) noticeably speeds up STT and TTS. If it feels sluggish, try a smaller Whisper model in `transcribe.py` (`model: "base.en"` is the default and already fairly light) or a smaller/faster Ollama model.
*   **Assistant sounds too fast/slow, or cuts you off / waits too long to respond.**
    Speaking pace is `default_speed` (Kokoro) or `speed` (Coqui) in `audio_module.py`. Response timing is the Fast↔Slow slider in the UI (or `speed_factor` default in `turndetect.py`) — see [Configuration](#configuration-).

---

## Alternative Setups

<details>
<summary><strong>🚀 Docker (Linux/GPU)</strong></summary>

Still works as upstream intended, and remains the easiest path if you have an NVIDIA GPU on Linux.

```bash
docker compose build
docker compose up -d
docker compose exec ollama ollama pull llama3.1:8b   # or whatever LLM_START_MODEL is set to
```
Open `http://localhost:8000`. Stop with `docker compose down`. Logs: `docker compose logs -f app`.

**Note:** if you customize `code/*.py` (model, persona, etc.), do it *before* `docker compose build` so it's baked into the image.
</details>

<details>
<summary><strong>🛠️ Windows via WSL</strong></summary>

If you'd rather use the macOS/Linux path from inside WSL2 instead of native PowerShell:
```bash
git clone https://github.com/KoljaB/RealtimeVoiceChat.git
cd RealtimeVoiceChat
./setup.sh
./start.sh start
```
Works the same as the Linux instructions above. GPU passthrough requires WSL2 + the NVIDIA CUDA-on-WSL driver.
</details>

<details>
<summary><strong>🪟 Windows via <code>install.bat</code> (upstream script)</strong></summary>

The original repo's Windows installer, which sets up CUDA 12.1 PyTorch and DeepSpeed:
```batch
install.bat
```
This is more involved than `setup.ps1` and assumes an NVIDIA GPU; prefer `setup.ps1` unless you specifically need DeepSpeed-accelerated Coqui TTS.
</details>

---

## Contributing 🤝

Got ideas or found a bug? Contributions are welcome! Feel free to open issues or submit pull requests.

## License 📜

The core codebase of this project is released under the **MIT License** (see the [LICENSE](./LICENSE) file for details).

This project relies on external specific TTS engines (like `Coqui XTTSv2`) and LLM providers which have their **own licensing terms**. Please ensure you comply with the licenses of all components you use.
