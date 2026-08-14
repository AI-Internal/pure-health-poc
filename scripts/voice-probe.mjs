// Dev probe for the /ws/voice socket. Exercises the pipeline without a browser.
//   node scripts/voice-probe.mjs text    -> retrieval + LLM (skips STT)
//   node scripts/voice-probe.mjs audio   -> synthesizes real speech with Gemini TTS,
//                                           streams it as 16kHz PCM16 frames through STT
import fs from "fs";
import WebSocket from "ws";

const mode = process.argv[2] || "text";
const SAMPLE_RATE = 16000;

const SPOKEN =
  "Hi, this is Eleanor Vance. I need to reschedule my cardiology appointment with Doctor Jenkins to Friday morning. Also, what will my copay be?";

// Build the same PCM16 @16kHz stream the browser AudioWorklet produces, by
// synthesizing speech with Gemini TTS and linearly resampling 24kHz -> 16kHz.
const synthesizePcm16k = async () => {
  const key = /GEMINI_API_KEY=(.*)/.exec(fs.readFileSync(".env.local", "utf8"))[1].trim();
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Say clearly: ${SPOKEN}` }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
        },
      }),
    },
  );
  const json = await res.json();
  const inline = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!inline) throw new Error("TTS returned no audio: " + JSON.stringify(json).slice(0, 200));

  const srcRate = parseInt(/rate=(\d+)/.exec(inline.mimeType)?.[1] || "24000", 10);
  const src = Buffer.from(inline.data, "base64");
  const srcSamples = src.length / 2;
  const dstSamples = Math.floor((srcSamples * SAMPLE_RATE) / srcRate);
  const dst = Buffer.alloc(dstSamples * 2);

  for (let i = 0; i < dstSamples; i++) {
    const pos = (i * srcRate) / SAMPLE_RATE;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, srcSamples - 1);
    const frac = pos - i0;
    const s = src.readInt16LE(i0 * 2) * (1 - frac) + src.readInt16LE(i1 * 2) * frac;
    dst.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s))), i * 2);
  }

  console.log(
    `[probe] TTS ${srcRate}Hz -> ${SAMPLE_RATE}Hz, ${dst.length} bytes ` +
      `(${(dstSamples / SAMPLE_RATE).toFixed(1)}s)`,
  );
  return dst;
};

const seed = [
  { sender: "executive", text: "Thank you for calling PureHealth Customer Support. My name is Alex. How can I help you today?" },
  { sender: "customer", text: "Hi Alex, my name is Eleanor Vance." },
];

// Two turns, so transcript accumulation / follow-up context is exercised too.
const TEXT_TURNS = [
  "I need to reschedule my cardiology appointment with Dr. Jenkins to Friday morning. What will my copay be?",
  "My date of birth is May fourteenth, nineteen eighty two. Does that work?",
];

const ws = new WebSocket("ws://localhost:3000/ws/voice");
let reply = "";
let turn = 0;

const nextTextTurn = () => {
  if (turn >= TEXT_TURNS.length) {
    ws.close();
    return;
  }
  console.log(`\n--- turn ${turn + 1}: "${TEXT_TURNS[turn]}"`);
  ws.send(JSON.stringify({ type: "text_utterance", text: TEXT_TURNS[turn] }));
  turn++;
};

ws.on("open", () => console.log("[probe] connected"));

ws.on("message", (raw) => {
  const msg = JSON.parse(raw.toString());

  if (msg.type === "ready") {
    console.log("[probe] <- ready");
    ws.send(JSON.stringify({ type: "start", transcript: seed }));

    if (mode === "text") {
      nextTextTurn();
      return;
    }

    // Real speech, framed exactly like the browser sends it (~128ms per frame).
    synthesizePcm16k()
      .then((pcm) => {
        const frameBytes = 4096;
        for (let off = 0; off < pcm.length; off += frameBytes) {
          ws.send(pcm.subarray(off, Math.min(off + frameBytes, pcm.length)));
        }
        console.log(`[probe] -> sent ${Math.ceil(pcm.length / frameBytes)} PCM frames`);
        ws.send(JSON.stringify({ type: "end_utterance" }));
      })
      .catch((err) => {
        console.error("[probe] TTS failed:", err.message);
        ws.close();
        process.exitCode = 1;
      });
    return;
  }

  if (msg.type === "stage") console.log(`[probe] <- stage: ${msg.stage}`);
  if (msg.type === "stt") console.log(`[probe] <- stt: "${msg.text}"`);
  if (msg.type === "retrieval") {
    console.log(`[probe] <- retrieval: ${msg.sources.length} chunks`);
    for (const s of msg.sources) console.log(`           ${s.score} ${s.title}`);
  }
  if (msg.type === "reply_delta") reply += msg.text;
  if (msg.type === "reply_done") {
    console.log(`[probe] <- reply_done (streamed ${reply.length} chars)`);
    console.log(`           "${msg.text}"`);
    reply = "";
    if (mode === "text") nextTextTurn();
    else ws.close();
  }
  if (msg.type === "idle") {
    console.log("[probe] <- idle (no speech detected)");
    ws.close();
  }
  if (msg.type === "error") {
    console.error(`[probe] <- error: ${msg.message}`);
    ws.close();
    process.exitCode = 1;
  }
});

ws.on("close", () => console.log("[probe] closed"));
ws.on("error", (err) => {
  console.error("[probe] socket error:", err.message);
  process.exitCode = 1;
});

const timeout = setTimeout(() => {
  console.error("[probe] timeout after 90s");
  process.exit(1);
}, 90000);
ws.on("close", () => clearTimeout(timeout));
