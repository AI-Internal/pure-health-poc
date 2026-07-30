(function() {
  const originalLog = console.log.bind(console);
  console.log = (...args) => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    originalLog(
      `[${hh}:${mm}:${ss}.${ms}]`,
      ...args
    );
  };
})();

const statusDiv = document.getElementById("status");
const messagesDiv = document.getElementById("messages");
const speedSlider = document.getElementById("speedSlider");
speedSlider.disabled = true;  // start disabled

// Phone-screen (call view) elements
const avatarWrap = document.getElementById("avatarWrap");
const avatarCore = document.getElementById("avatarCore");
const callStatusText = document.getElementById("callStatusText");
const callStatusSub = document.getElementById("callStatusSub");
const liveCaptionEl = document.getElementById("liveCaption");

// Agent activity (left pane) elements
const activityCurrentEl = document.getElementById("activityCurrent");
const activityIconEl = document.getElementById("activityIcon");
const activityToolNameEl = document.getElementById("activityToolName");
const activityStageEl = document.getElementById("activityStage");
const activityProgressEl = document.getElementById("activityProgress");
const activityLogEl = document.getElementById("activityLog");

let socket = null;
let audioContext = null;
let mediaStream = null;
let micWorkletNode = null;
let ttsWorkletNode = null;

let isTTSPlaying = false;
let ignoreIncomingTTS = false;

let bgSourceNode = null;
let bgGainNode = null;
const BG_AMBIENCE_VOLUME = 0.09;

let chatHistory = [];
let typingUser = "";
let typingAssistant = "";
let typingUserRaw = "";
let typingAssistantRaw = "";

// --- Agent tool activity: friendly display names/icons for the tool-routing agent ---
const TOOL_META = {
  greeting: { name: "Greeting Handler", icon: "👋", color: "var(--tool-greeting)" },
  verify_identity: { name: "Identity Verification", icon: "🪪", color: "var(--tool-verify_identity)" },
  search_policy_documents: { name: "Policy Knowledge Base", icon: "📚", color: "var(--tool-search_policy_documents)" },
  query_structured_data: { name: "Salesforce Structured Data Lookup", icon: "🗄️", color: "var(--tool-query_structured_data)" },
  out_of_scope: { name: "Scope Check", icon: "🚫", color: "var(--tool-out_of_scope)" },
};
const DEFAULT_TOOL_META = { name: "Routing…", icon: "🧭", color: "var(--tool-default)" };

const STAGE_META = {
  start: { label: "Analyzing your request…", progress: 12, done: false },
  routed: { label: "Selecting the right tool…", progress: 32, done: false },
  tool_executed: { label: "Tool finished — gathering results…", progress: 62, done: false },
  first_token: { label: "Composing the answer…", progress: 85, done: false },
  answer_complete: { label: "Response ready", progress: 100, done: true },
  error: { label: "Ran into an error", progress: 100, done: true, error: true },
};

let currentToolKey = null;
let currentStageKey = null;

function handleToolStatus(kind, detail) {
  if (kind === "stage") {
    if (detail === "start") {
      currentToolKey = null;
    }
    currentStageKey = detail;
    updateActivityCard();
    if (detail === "answer_complete" || detail === "error") {
      logActivityEntry();
    }
    return;
  }
  if (kind === "tool") {
    currentToolKey = detail;
    updateActivityCard();
  }
}

function updateActivityCard() {
  const toolMeta = currentToolKey ? (TOOL_META[currentToolKey] || DEFAULT_TOOL_META) : DEFAULT_TOOL_META;
  const stageMeta = STAGE_META[currentStageKey] || STAGE_META.start;

  activityCurrentEl.classList.remove("idle");
  activityCurrentEl.style.setProperty("--tool-color", toolMeta.color);
  activityIconEl.textContent = toolMeta.icon;
  activityIconEl.style.setProperty("--tool-color", toolMeta.color);
  activityToolNameEl.textContent = toolMeta.name;

  const marker = stageMeta.done
    ? `<span class="spinner ${stageMeta.error ? "" : "done"}"></span>`
    : `<span class="spinner"></span>`;
  activityStageEl.innerHTML = marker + `<span class="stage-label">${escapeHtml(stageMeta.label)}</span>`;
  activityProgressEl.style.width = stageMeta.progress + "%";
  activityProgressEl.style.setProperty("--tool-color", toolMeta.color);
}

function logActivityEntry() {
  document.getElementById("activityEmpty")?.remove();
  const toolMeta = currentToolKey ? (TOOL_META[currentToolKey] || DEFAULT_TOOL_META) : DEFAULT_TOOL_META;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");

  const entry = document.createElement("div");
  entry.className = "log-entry";
  entry.innerHTML = `
    <div class="log-icon" style="--tool-color:${toolMeta.color}">${toolMeta.icon}</div>
    <div class="log-text">
      <b>${escapeHtml(toolMeta.name)}</b> ${currentStageKey === "error" ? "ran into an error" : "answered the question"}
      <span class="log-time">${hh}:${mm}:${ss}</span>
    </div>`;
  // .activity-log uses column-reverse, so appending keeps the newest entry visually on top.
  activityLogEl.appendChild(entry);
  while (activityLogEl.children.length > 12) {
    activityLogEl.removeChild(activityLogEl.firstChild);
  }
}

function resetActivityPane() {
  currentToolKey = null;
  currentStageKey = null;
  activityCurrentEl.classList.add("idle");
  activityCurrentEl.style.removeProperty("--tool-color");
  activityIconEl.textContent = "💤";
  activityIconEl.style.removeProperty("--tool-color");
  activityToolNameEl.textContent = "Idle";
  activityStageEl.textContent = "Waiting for a question…";
  activityProgressEl.style.width = "0%";
  activityLogEl.innerHTML = '<div class="activity-empty" id="activityEmpty">Tool usage will appear here as the assistant answers.</div>';
}

// --- Phone-screen call state (avatar + status text + live caption) ---
const CALL_STATES = {
  idle:       { icon: "☎️",  text: "Not connected",     sub: "Press play to start the call" },
  connecting: { icon: "📡",  text: "Connecting…",        sub: "Setting up microphone and audio" },
  listening:  { icon: "🎙️", text: "Listening…",         sub: "Speak now — Pulse is on the line" },
  speaking:   { icon: "💬",  text: "Pulse is speaking…", sub: "" },
  stopped:    { icon: "☎️",  text: "Call ended",         sub: "Press play to start a new call" },
  error:      { icon: "⚠️",  text: "Connection error",   sub: "Check mic permissions and try again" },
};

function setCallState(state) {
  const s = CALL_STATES[state] || CALL_STATES.idle;
  avatarWrap.classList.toggle("active", state === "listening" || state === "speaking" || state === "connecting");
  avatarWrap.classList.toggle("speaking", state === "speaking");
  avatarCore.textContent = s.icon;
  callStatusText.textContent = s.text;
  callStatusSub.textContent = s.sub;
}

function updateLiveCaption() {
  const speakerLabel = typingAssistantRaw ? "Pulse: " : "You: ";
  const text = typingAssistantRaw || typingUserRaw;
  if (text && text.trim()) {
    liveCaptionEl.textContent = speakerLabel + text;
    liveCaptionEl.classList.add("visible");
  } else {
    liveCaptionEl.classList.remove("visible");
  }
}

// --- batching + fixed 8‑byte header setup ---
const BATCH_SAMPLES = 2048;
const HEADER_BYTES  = 8;
const FRAME_BYTES   = BATCH_SAMPLES * 2;
const MESSAGE_BYTES = HEADER_BYTES + FRAME_BYTES;

const bufferPool = [];
let batchBuffer = null;
let batchView = null;
let batchInt16 = null;
let batchOffset = 0;

function initBatch() {
  if (!batchBuffer) {
    batchBuffer = bufferPool.pop() || new ArrayBuffer(MESSAGE_BYTES);
    batchView   = new DataView(batchBuffer);
    batchInt16  = new Int16Array(batchBuffer, HEADER_BYTES);
    batchOffset = 0;
  }
}

function flushBatch() {
  const ts = Date.now() & 0xFFFFFFFF;
  batchView.setUint32(0, ts, false);
  const flags = isTTSPlaying ? 1 : 0;
  batchView.setUint32(4, flags, false);

  socket.send(batchBuffer);

  bufferPool.push(batchBuffer);
  batchBuffer = null;
}

function flushRemainder() {
  if (batchOffset > 0) {
    for (let i = batchOffset; i < BATCH_SAMPLES; i++) {
      batchInt16[i] = 0;
    }
    flushBatch();
  }
}

function initAudioContext() {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
}

function base64ToInt16Array(b64) {
  const raw = atob(b64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) {
    view[i] = raw.charCodeAt(i);
  }
  return new Int16Array(buf);
}

async function startRawPcmCapture() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: { ideal: 24000 },
        channelCount: 1,
        echoCancellation: true,
        // autoGainControl: true,
        noiseSuppression: true
      }
    });
    mediaStream = stream;
    initAudioContext();
    await audioContext.audioWorklet.addModule('/static/pcmWorkletProcessor.js');
    micWorkletNode = new AudioWorkletNode(audioContext, 'pcm-worklet-processor');

    micWorkletNode.port.onmessage = ({ data }) => {
      const incoming = new Int16Array(data);
      let read = 0;
      while (read < incoming.length) {
        initBatch();
        const toCopy = Math.min(
          incoming.length - read,
          BATCH_SAMPLES - batchOffset
        );
        batchInt16.set(
          incoming.subarray(read, read + toCopy),
          batchOffset
        );
        batchOffset += toCopy;
        read       += toCopy;
        if (batchOffset === BATCH_SAMPLES) {
          flushBatch();
        }
      }
    };

    const source = audioContext.createMediaStreamSource(stream);
    source.connect(micWorkletNode);
    statusDiv.textContent = "Recording...";
    setCallState("listening");
  } catch (err) {
    statusDiv.textContent = "Mic access denied.";
    setCallState("error");
    console.error(err);
  }
}

async function setupTTSPlayback() {
  await audioContext.audioWorklet.addModule('/static/ttsPlaybackProcessor.js');
  ttsWorkletNode = new AudioWorkletNode(
    audioContext,
    'tts-playback-processor'
  );

  ttsWorkletNode.port.onmessage = (event) => {
    const { type } = event.data;
    if (type === 'ttsPlaybackStarted') {
      if (!isTTSPlaying && socket && socket.readyState === WebSocket.OPEN) {
        isTTSPlaying = true;
        console.log(
          "TTS playback started. Reason: ttsWorkletNode Event ttsPlaybackStarted."
        );
        socket.send(JSON.stringify({ type: 'tts_start' }));
        setCallState("speaking");
      }
    } else if (type === 'ttsPlaybackStopped') {
      if (isTTSPlaying && socket && socket.readyState === WebSocket.OPEN) {
        isTTSPlaying = false;
        console.log(
          "TTS playback stopped. Reason: ttsWorkletNode Event ttsPlaybackStopped."
        );
        socket.send(JSON.stringify({ type: 'tts_stop' }));
        setCallState(socket && socket.readyState === WebSocket.OPEN ? "listening" : "idle");
      }
    }
  };
  ttsWorkletNode.connect(audioContext.destination);
}

async function startBackgroundAmbience() {
  try {
    const response = await fetch('/static/callcenter_bg.wav');
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    bgGainNode = audioContext.createGain();
    bgGainNode.gain.value = BG_AMBIENCE_VOLUME;
    bgGainNode.connect(audioContext.destination);

    bgSourceNode = audioContext.createBufferSource();
    bgSourceNode.buffer = audioBuffer;
    bgSourceNode.loop = true;
    bgSourceNode.connect(bgGainNode);
    bgSourceNode.start(0);
  } catch (err) {
    console.error("Failed to start background ambience:", err);
  }
}

function cleanupAudio() {
  if (micWorkletNode) {
    micWorkletNode.disconnect();
    micWorkletNode = null;
  }
  if (ttsWorkletNode) {
    ttsWorkletNode.disconnect();
    ttsWorkletNode = null;
  }
  if (bgSourceNode) {
    bgSourceNode.stop();
    bgSourceNode.disconnect();
    bgSourceNode = null;
  }
  if (bgGainNode) {
    bgGainNode.disconnect();
    bgGainNode = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  if (mediaStream) {
    mediaStream.getAudioTracks().forEach(track => track.stop());
    mediaStream = null;
  }
}

function renderMessages() {
  messagesDiv.innerHTML = "";
  if (!chatHistory.length && !typingUser && !typingAssistant) {
    messagesDiv.innerHTML = '<div class="transcript-empty" id="transcriptEmpty">Conversation will appear here.</div>';
  } else {
    chatHistory.forEach(msg => {
      const bubble = document.createElement("div");
      bubble.className = `bubble ${msg.role}`;
      bubble.textContent = msg.content;
      messagesDiv.appendChild(bubble);
    });
    if (typingUser) {
      const typing = document.createElement("div");
      typing.className = "bubble user typing";
      typing.innerHTML = typingUser + '<span style="opacity:.6;">✏️</span>';
      messagesDiv.appendChild(typing);
    }
    if (typingAssistant) {
      const typing = document.createElement("div");
      typing.className = "bubble assistant typing";
      typing.innerHTML = typingAssistant + '<span style="opacity:.6;">✏️</span>';
      messagesDiv.appendChild(typing);
    }
  }
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  updateLiveCaption();
}

function handleJSONMessage({ type, content, kind, detail }) {
  if (type === "partial_user_request") {
    typingUserRaw = content?.trim() ? content : "";
    typingUser = typingUserRaw ? escapeHtml(typingUserRaw) : "";
    if (typingUserRaw) setCallState("listening");
    renderMessages();
    return;
  }
  if (type === "final_user_request") {
    if (content?.trim()) {
      chatHistory.push({ role: "user", content, type: "final" });
    }
    typingUser = "";
    typingUserRaw = "";
    renderMessages();
    return;
  }
  if (type === "partial_assistant_answer") {
    typingAssistantRaw = content?.trim() ? content : "";
    typingAssistant = typingAssistantRaw ? escapeHtml(typingAssistantRaw) : "";
    renderMessages();
    return;
  }
  if (type === "final_assistant_answer") {
    if (content?.trim()) {
      chatHistory.push({ role: "assistant", content, type: "final" });
    }
    typingAssistant = "";
    typingAssistantRaw = "";
    renderMessages();
    return;
  }
  if (type === "tool_status") {
    handleToolStatus(kind, detail);
    return;
  }
  if (type === "tts_chunk") {
    if (ignoreIncomingTTS) return;
    const int16Data = base64ToInt16Array(content);
    if (ttsWorkletNode) {
      ttsWorkletNode.port.postMessage(int16Data);
    }
    return;
  }
  if (type === "tts_interruption") {
    if (ttsWorkletNode) {
      ttsWorkletNode.port.postMessage({ type: "clear" });
    }
    isTTSPlaying = false;
    ignoreIncomingTTS = false;
    setCallState(socket && socket.readyState === WebSocket.OPEN ? "listening" : "idle");
    return;
  }
  if (type === "stop_tts") {
    if (ttsWorkletNode) {
      ttsWorkletNode.port.postMessage({ type: "clear" });
    }
    isTTSPlaying = false;
    ignoreIncomingTTS = true;
    console.log("TTS playback stopped. Reason: tts_interruption.");
    socket.send(JSON.stringify({ type: 'tts_stop' }));
    setCallState(socket && socket.readyState === WebSocket.OPEN ? "listening" : "idle");
    return;
  }
}

function escapeHtml(str) {
  return (str ?? '')
    .replace(/&/g, "&amp;")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "&quot;");
}

// UI Controls

document.getElementById("clearBtn").onclick = () => {
  chatHistory = [];
  typingUser = typingAssistant = "";
  typingUserRaw = typingAssistantRaw = "";
  renderMessages();
  resetActivityPane();
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'clear_history' }));
  }
};

speedSlider.addEventListener("input", (e) => {
  const speedValue = parseInt(e.target.value);
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({
      type: 'set_speed',
      speed: speedValue
    }));
  }
  console.log("Speed setting changed to:", speedValue);
});

document.getElementById("startBtn").onclick = async () => {
  if (socket && socket.readyState === WebSocket.OPEN) {
    statusDiv.textContent = "Already recording.";
    return;
  }
  statusDiv.textContent = "Initializing connection...";
  setCallState("connecting");
  resetActivityPane();

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${wsProto}//${location.host}/ws`);

  socket.onopen = async () => {
    statusDiv.textContent = "Connected. Activating mic and TTS…";
    await startRawPcmCapture();
    await setupTTSPlayback();
    await startBackgroundAmbience();
    speedSlider.disabled = false;
  };

  socket.onmessage = (evt) => {
    if (typeof evt.data === "string") {
      try {
        const msg = JSON.parse(evt.data);
        handleJSONMessage(msg);
      } catch (e) {
        console.error("Error parsing message:", e);
      }
    }
  };

  socket.onclose = () => {
    statusDiv.textContent = "Connection closed.";
    flushRemainder();
    cleanupAudio();
    speedSlider.disabled = true;
    setCallState("stopped");
  };

  socket.onerror = (err) => {
    statusDiv.textContent = "Connection error.";
    cleanupAudio();
    console.error(err);
    speedSlider.disabled = true;
    setCallState("error");
  };
};

document.getElementById("stopBtn").onclick = () => {
  if (socket && socket.readyState === WebSocket.OPEN) {
    flushRemainder();
    socket.close();
  }
  cleanupAudio();
  statusDiv.textContent = "Stopped.";
  setCallState("stopped");
};

document.getElementById("copyBtn").onclick = () => {
  const text = chatHistory
    .map(msg => `${msg.role.charAt(0).toUpperCase() + msg.role.slice(1)}: ${msg.content}`)
    .join('\n');
  
  navigator.clipboard.writeText(text)
    .then(() => console.log("Conversation copied to clipboard"))
    .catch(err => console.error("Copy failed:", err));
};

// First render
renderMessages();
setCallState("idle");
resetActivityPane();
