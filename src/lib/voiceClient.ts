// Browser side of the real-time two-party voice call: customer <-> human agent.
//
// Captures the mic with an AudioWorklet, does simple RMS-based VAD to find
// utterance boundaries, and streams raw PCM16 @16kHz over a WebSocket to
// /ws/voice. The server relays the OTHER party's raw audio back over the same
// socket, which this module plays through a small jitter-buffered AudioContext
// queue -- there is no AI-synthesized voice anywhere in this flow, both parties
// are real humans hearing each other live.
//
// WebSocket rather than WebRTC because a VS Code port-forward tunnel only
// forwards TCP/HTTP -- WebRTC media is UDP over ICE and would need a TURN server.

export type CallRole = 'customer' | 'agent';

export type VoiceState =
  | 'idle'
  | 'connecting'
  | 'waiting'
  | 'listening'
  | 'transcribing'
  | 'retrieving'
  | 'thinking';

export interface VoiceHandlers {
  onState?: (state: VoiceState) => void;
  onTranscript?: (sender: 'customer' | 'executive', text: string) => void;
  onSuggestion?: (suggestion: any) => void;
  onPeerDisconnected?: () => void;
  onEnded?: () => void;
  onRejected?: () => void;
  onError?: (message: string) => void;
}

export interface VoiceCall {
  stop: () => void;
  setMuted: (muted: boolean) => void;
}

const TARGET_RATE = 16000;
const VAD_THRESHOLD = 0.015; // RMS above this counts as voiced
const VAD_ONSET_BLOCKS = 2; // consecutive voiced blocks needed to open an utterance
const VAD_SILENCE_MS = 550; // trailing silence that closes an utterance -- short for latency, but long enough that a natural mid-sentence pause doesn't get cut off
const PREROLL_BLOCKS = 6; // ~250ms kept before onset so words aren't clipped

// Buffers 2048 samples per post to keep main-thread message volume sane
// (the default 128-sample render quantum would be ~375 messages/second).
const WORKLET_SRC = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(2048);
    this._n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this._buf[this._n++] = ch[i];
        if (this._n === this._buf.length) {
          this.port.postMessage(this._buf.slice(0));
          this._n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

const floatToPcm16 = (input: Float32Array): ArrayBuffer => {
  const out = new DataView(new ArrayBuffer(input.length * 2));
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out.buffer;
};

const pcm16ToFloat = (input: ArrayBuffer): Float32Array => {
  const view = new DataView(input);
  const out = new Float32Array(input.byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    const s = view.getInt16(i * 2, true);
    out[i] = s < 0 ? s / 0x8000 : s / 0x7fff;
  }
  return out;
};

// Only used when the browser refuses a 16kHz AudioContext (Chrome/Edge honour it).
const resample = (input: Float32Array, from: number, to: number): Float32Array => {
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = pos - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
};

const rms = (buf: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
};

export const isVoiceSupported = (): boolean =>
  typeof window !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia) &&
  typeof AudioWorkletNode !== 'undefined';

export const joinCall = async (
  role: CallRole,
  callId: string,
  handlers: VoiceHandlers,
): Promise<VoiceCall> => {
  if (!isVoiceSupported()) {
    throw new Error('This browser cannot capture microphone audio. Use Chrome or Edge over HTTPS.');
  }

  let state: VoiceState = 'connecting';
  const setState = (next: VoiceState) => {
    if (state === next) return;
    state = next;
    handlers.onState?.(next);
  };
  setState('connecting');

  // 1. Microphone
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true, // stops the mic re-hearing the relayed peer audio
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  // 2. Socket -- role + callId tell the server which side of the call this is.
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(
    `${proto}//${location.host}/ws/voice?callId=${encodeURIComponent(callId)}&role=${role}`,
  );
  ws.binaryType = 'arraybuffer';

  // 3. Audio graph
  const ctx = new AudioContext({ sampleRate: TARGET_RATE });
  await ctx.resume();
  const blobUrl = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(blobUrl);
  const source = ctx.createMediaStreamSource(stream);
  const capture = new AudioWorkletNode(ctx, 'pcm-capture');
  source.connect(capture);
  // Not connected to ctx.destination on purpose -- that would echo the mic to the speakers.

  // --- playback of the other party's relayed live audio (small jitter buffer) ---
  let nextStartTime = 0;
  const playRemoteAudio = (data: ArrayBuffer) => {
    const floats = pcm16ToFloat(data);
    if (!floats.length) return;
    const buffer = ctx.createBuffer(1, floats.length, TARGET_RATE);
    buffer.copyToChannel(floats, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime, nextStartTime);
    src.start(startAt);
    nextStartTime = startAt + buffer.duration;
  };

  // --- VAD state (decides when to close an outgoing utterance) ---
  let voicedRun = 0;
  let utteranceOpen = false;
  let silenceStart = 0;
  const preroll: ArrayBuffer[] = [];

  // Real mute: while true, no audio is captured/sent at all -- lets one person
  // test both roles solo (mute whichever tab they aren't speaking as) without
  // both mics picking up the same room audio.
  let muted = false;
  const setMuted = (next: boolean) => {
    muted = next;
  };

  const canCapture = () => state === 'listening' && !muted && ws.readyState === WebSocket.OPEN;

  capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
    if (!canCapture()) {
      // Reset so a moment of silence never becomes the next utterance's onset.
      voicedRun = 0;
      utteranceOpen = false;
      preroll.length = 0;
      return;
    }

    const block = ctx.sampleRate === TARGET_RATE
      ? event.data
      : resample(event.data, ctx.sampleRate, TARGET_RATE);

    const level = rms(event.data);
    const pcm = floatToPcm16(block);

    if (level >= VAD_THRESHOLD) {
      voicedRun++;
      if (!utteranceOpen && voicedRun >= VAD_ONSET_BLOCKS) {
        utteranceOpen = true;
        for (const buffered of preroll) ws.send(buffered); // include the word onset
        preroll.length = 0;
      }
      silenceStart = 0;
    } else {
      voicedRun = 0;
    }

    if (utteranceOpen) {
      ws.send(pcm);
      if (level < VAD_THRESHOLD) {
        if (!silenceStart) silenceStart = performance.now();
        else if (performance.now() - silenceStart >= VAD_SILENCE_MS) {
          utteranceOpen = false;
          silenceStart = 0;
          ws.send(JSON.stringify({ type: 'end_utterance' }));
        }
      }
    } else {
      preroll.push(pcm);
      if (preroll.length > PREROLL_BLOCKS) preroll.shift();
    }
  };

  // --- socket messages ---
  ws.onmessage = (event) => {
    if (event.data instanceof ArrayBuffer) {
      playRemoteAudio(event.data);
      return;
    }

    let msg: any;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'joined':
        setState('waiting');
        break;
      case 'call_active':
        setState('listening');
        break;
      case 'stage':
        if (msg.stage === 'transcribing') setState('transcribing');
        if (msg.stage === 'retrieving') setState('retrieving');
        if (msg.stage === 'thinking') setState('thinking');
        break;
      case 'stt':
        handlers.onTranscript?.(msg.sender, msg.text);
        break;
      case 'suggestion':
        handlers.onSuggestion?.(msg.suggestion);
        break;
      case 'idle':
        setState('listening');
        break;
      case 'peer_disconnected':
        handlers.onPeerDisconnected?.();
        break;
      case 'ended':
        handlers.onEnded?.();
        stop();
        break;
      case 'rejected':
        handlers.onRejected?.();
        stop();
        break;
      case 'error':
        handlers.onError?.(msg.message);
        break;
    }
  };

  ws.onerror = () => handlers.onError?.('Voice connection failed.');
  ws.onclose = () => setState('idle');

  let stopped = false;
  const stop = () => {
    if (stopped) return; // idempotent -- the 'ended' message and the caller's own end-call button can both invoke this
    stopped = true;
    capture.port.onmessage = null;
    capture.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    if (ctx.state !== 'closed') void ctx.close();
    URL.revokeObjectURL(blobUrl);
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    setState('idle');
  };

  return { stop, setMuted };
};
