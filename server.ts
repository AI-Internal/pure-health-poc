import dotenv from "dotenv";
// override: true because a stale, quote-wrapped GEMINI_API_KEY in the shell
// environment would otherwise win and every Gemini call would 400.
dotenv.config({ path: ".env.local", override: true, quiet: true });
dotenv.config({ quiet: true });

import express from "express";
import path from "path";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import {
  mockDocuments,
  mockGraphNodes,
  mockGraphEdges,
  mockTools,
  mockPromptConfig,
} from "./src/data/mockData.js";
import {
  pool,
  mapCustomer,
  mapMedicalHistory,
  mapHospital,
  mapAppointment,
} from "./server/db.js";

async function startServer() {
  const app = express();
  const PORT = 3000;
  const httpServer = createServer(app);

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));

  // In-memory store for active Twilio calls and live demo streams
  interface ActiveTwilioCall {
    callSid: string;
    from: string;
    to: string;
    status: 'ringing' | 'in-progress' | 'completed';
    startTime: string;
    durationSeconds: number;
    callerName: string;
    patientId: string;
    transcript: Array<{
      id: string;
      sender: 'customer' | 'executive' | 'ai-note';
      text: string;
      timestamp: string;
    }>;
    aiSuggestions?: any;
    toolExecutions: any[];
    isTwilioLive: boolean;
  }

  let activeTwilioCallStore: ActiveTwilioCall | null = null;
  const pastTwilioCallsStore: ActiveTwilioCall[] = [];

  // gemini-2.5-flash returns 404 "no longer available to new users" on current keys.
  // gemini-3.6-flash is also what mockData.ts already advertises as the copilot LLM.
  const GEMINI_MODEL = "gemini-3.6-flash";

  // The live voice path is latency-critical, so it uses the flash-lite tier.
  // Measured on this key (6.5s utterance): STT 10.1s -> 2.1s, retrieval 6.1s -> 1.2s,
  // reply 3.3s -> 0.85s, with identical transcription accuracy.
  // gemini-3.5-flash-lite returns a persistent 503 "high demand" on this key/region
  // (reproduced 3x, incl. plain generateContentStream with no app code involved) --
  // gemini-3.1-flash-lite is the same tier and already proven working for STT.
  const VOICE_STT_MODEL = "gemini-3.1-flash-lite";
  const VOICE_MODEL = "gemini-3.1-flash-lite";

  // Helper to lazily initialize Gemini client safely
  const getGeminiClient = () => {
    // Tolerate a value that was accidentally stored with surrounding quotes.
    const apiKey = process.env.GEMINI_API_KEY?.trim().replace(/^['"]|['"]$/g, "");
    if (!apiKey) {
      console.warn("GEMINI_API_KEY is not set. AI features will fallback to smart mock rules.");
      return null;
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  };

  // --- VOICE PIPELINE HELPERS (shared by HTTP routes and the /ws/voice socket) ---

  const VOICE_SAMPLE_RATE = 16000;

  // Wrap raw mono PCM16 in a 44-byte RIFF/WAVE header. Gemini accepts audio/wav
  // inline data; it does not document audio/webm, which is all MediaRecorder emits.
  const pcmToWav = (pcm: Buffer, sampleRate = VOICE_SAMPLE_RATE): Buffer => {
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16); // fmt chunk size
    header.writeUInt16LE(1, 20); // PCM
    header.writeUInt16LE(1, 22); // mono
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28); // byte rate
    header.writeUInt16LE(2, 32); // block align
    header.writeUInt16LE(16, 34); // bits per sample
    header.write("data", 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
  };

  // Gemini's audio transcription occasionally hallucinates a plausible-sounding
  // sentence (or wraps the answer in SRT/VTT-style timestamps) on short, quiet, or
  // ambiguous clips instead of admitting it can't make out real words. The prompt
  // below explicitly forbids that; NO_SPEECH_MARKER/TIMESTAMP_PREFIX below then
  // catch the cases where the model still adds stray formatting around its answer.
  const NO_SPEECH_MARKER = /\[no speech\]/i;
  const TIMESTAMP_PREFIX = /^\s*\[?\d{1,2}:\d{2}(:\d{2})?(\s*-\s*\d{1,2}:\d{2}(:\d{2})?)?\]?\s*/;

  // STEP: Speech-to-Text via Gemini multimodal audio input.
  const transcribeAudio = async (wav: Buffer): Promise<string> => {
    const ai = getGeminiClient();
    if (!ai) return "";

    const response = await ai.models.generateContent({
      model: VOICE_STT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "audio/wav", data: wav.toString("base64") } },
            {
              text:
                "Transcribe the spoken audio verbatim in English. Return ONLY the exact words spoken -- " +
                "no timestamps, no preamble, no quotes, no captions/subtitle formatting, no commentary. " +
                "Do not guess or invent words you are not confident were actually said. If the audio is " +
                "silent, unintelligible, pure background noise, or too short or faint to make out real " +
                "words, return exactly: [no speech]",
            },
          ],
        },
      ],
    });

    const raw = (response.text || "").trim();
    if (!raw || NO_SPEECH_MARKER.test(raw)) return "";
    return raw.replace(TIMESTAMP_PREFIX, "").trim();
  };

  // STEP: Retrieval. Extracted verbatim from POST /api/knowledge/rag-search so the
  // HTTP route and the voice socket share one implementation.
  const runRagSearch = async (
    query: string,
    strategy?: string,
    model: string = GEMINI_MODEL,
  ): Promise<{ results: any[] }> => {
    const ai = getGeminiClient();

    if (ai && query) {
      try {
        const prompt = `You are a RAG Vector Search Engine for a Healthcare System.
User Query: "${query}"
Retrieval Strategy: "${strategy || "hybrid-rag-graph"}"

Available Document Corpus:
1. St_Jude_Appointment_Cancellation_Policy_2026.pdf (Cancellation notice requirement: 24h before appointment, zero fee).
2. Aetna_Select_Healthcare_Coverage_Guidelines_2026.pdf (Gold PPO Premier: Specialist copay $25, in-network 90% coverage).
3. Doctor_Schedules_Cardiology_Q3_2026.xlsx (Dr. Sarah Jenkins: Mon/Wed/Fri 8AM-4PM).
4. Patient_Authentication_HIPAA_Standard.docx (Requires DOB and Policy ID or 2FA SMS OTP).

Return JSON with matched chunks:
- results: array of objects { documentTitle, chunkText, relevanceScore (0-1), category, pageNumber }
`;

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                results: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      documentTitle: { type: Type.STRING },
                      chunkText: { type: Type.STRING },
                      relevanceScore: { type: Type.NUMBER },
                      category: { type: Type.STRING },
                      pageNumber: { type: Type.NUMBER },
                    },
                    required: ["documentTitle", "chunkText", "relevanceScore", "category"],
                  },
                },
              },
              required: ["results"],
            },
          },
        });

        if (response.text) {
          return JSON.parse(response.text);
        }
      } catch (err) {
        console.error("RAG search error, using fallback corpus:", err);
      }
    }

    // Fallback search results
    return {
      results: [
        {
          documentTitle: "St_Jude_Appointment_Cancellation_Policy_2026.pdf",
          chunkText:
            "Patients may reschedule or cancel appointments up to 24 hours in advance without incurring any penalty or fee. Rescheduling requests made within 24 hours are subject to a $25 administrative fee unless waived by clinical supervisor.",
          relevanceScore: 0.98,
          category: "Hospital SOPs",
          pageNumber: 4,
        },
        {
          documentTitle: "Aetna_Select_Healthcare_Coverage_Guidelines_2026.pdf",
          chunkText:
            "In-network Specialist Services (Cardiology, Neurology, Endocrinology): Covered at 90% after individual deductible. Co-payment per visit: $25. No prior authorization needed for standard consultations.",
          relevanceScore: 0.94,
          category: "Insurance Policies",
          pageNumber: 12,
        },
        {
          documentTitle: "Patient_Authentication_HIPAA_Standard.docx",
          chunkText:
            "HIPAA Security Guideline Section 4.1: Representatives must verify two identifiers (e.g. Full Name + DOB, or Policy Number + SMS OTP) prior to reading clinical lab reports or modifying appointment schedules.",
          relevanceScore: 0.89,
          category: "Compliance",
          pageNumber: 2,
        },
      ],
    };
  };

  type CallRole = "customer" | "agent";

  interface CallTranscriptTurn {
    sender: "customer" | "executive";
    text: string;
  }

  interface CallSession {
    id: string;
    status: "ringing" | "active" | "ended";
    transcript: CallTranscriptTurn[];
    customerWs: WebSocket | null;
    agentWs: WebSocket | null;
    customerChunks: Buffer[];
    customerBytes: number;
    agentChunks: Buffer[];
    agentBytes: number;
    customerBusy: boolean;
    agentBusy: boolean;
    // Set once the agent identifies the caller via the identify_customer /
    // create_customer tools, so generateAgentSuggestion can ground its prompt
    // in the real DB record instead of a hardcoded placeholder.
    identifiedCustomer: ReturnType<typeof mapCustomer> | null;
  }

  // Single active call at a time -- POC scope, same convention as activeTwilioCallStore above.
  let activeCall: CallSession | null = null;

  const sendJson = (ws: WebSocket | null, payload: Record<string, unknown>) => {
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  };

  // Shared response schema for AI copilot suggestions, used by both the
  // POST /api/copilot/suggest REST route and the live customer<->agent call below,
  // so the agent's existing Copilot panel renders either source identically.
  const COPILOT_SUGGESTION_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      intent: { type: Type.STRING },
      confidence: { type: Type.NUMBER },
      needsAuth: { type: Type.BOOLEAN },
      suggestedReplies: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            text: { type: Type.STRING },
            type: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ["id", "text", "type", "reason"],
        },
      },
      suggestedQuestions: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      recommendedActions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            label: { type: Type.STRING },
            toolName: { type: Type.STRING },
            payload: { type: Type.OBJECT },
            status: { type: Type.STRING },
          },
          required: ["id", "label", "toolName"],
        },
      },
      groundedSources: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            title: { type: Type.STRING },
            sourceType: { type: Type.STRING },
            chunkContent: { type: Type.STRING },
            confidenceScore: { type: Type.NUMBER },
          },
        },
      },
      nextProbableQuestion: { type: Type.STRING },
    },
    required: [
      "intent",
      "confidence",
      "needsAuth",
      "suggestedReplies",
      "suggestedQuestions",
      "recommendedActions",
      "groundedSources",
      "nextProbableQuestion",
    ],
  };

  // Same shape minus needsAuth/suggestedQuestions/nextProbableQuestion -- none of
  // those are rendered anywhere in the live-call Copilot panel, so asking Gemini
  // to generate them on every customer utterance was pure wasted latency. The
  // dropped fields are filled back in with empty defaults in generateAgentSuggestion
  // so the client-side AISuggestion shape is unaffected.
  const VOICE_SUGGESTION_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      intent: COPILOT_SUGGESTION_SCHEMA.properties.intent,
      confidence: COPILOT_SUGGESTION_SCHEMA.properties.confidence,
      suggestedReplies: COPILOT_SUGGESTION_SCHEMA.properties.suggestedReplies,
      recommendedActions: COPILOT_SUGGESTION_SCHEMA.properties.recommendedActions,
      groundedSources: COPILOT_SUGGESTION_SCHEMA.properties.groundedSources,
    },
    required: ["intent", "confidence", "suggestedReplies", "recommendedActions", "groundedSources"],
  };

  // --- API ROUTES ---

  // Health check & Twilio Config
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      geminiConnected: Boolean(process.env.GEMINI_API_KEY),
      twilioConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
    });
  });

  // Twilio Setup & Webhook URLs
  app.get("/api/twilio/config", (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers.host || 'localhost:3000';
    const baseUrl = `${protocol}://${host}`;

    res.json({
      webhookVoiceUrl: `${baseUrl}/api/twilio/voice`,
      webhookGatherUrl: `${baseUrl}/api/twilio/gather`,
      webhookStatusUrl: `${baseUrl}/api/twilio/status`,
      accountSidConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID),
      authTokenConfigured: Boolean(process.env.TWILIO_AUTH_TOKEN),
      phoneNumberConfigured: process.env.TWILIO_PHONE_NUMBER || '+1 (800) 555-0199',
      hasActiveCall: Boolean(activeTwilioCallStore && activeTwilioCallStore.status === 'in-progress'),
      activeCallDetails: activeTwilioCallStore,
    });
  });

  // 1. Twilio Inbound Voice Webhook Endpoint (/api/twilio/voice)
  // Twilio POSTs or GETs here when an incoming call arrives on a Twilio phone number
  app.all("/api/twilio/voice", (req, res) => {
    const callSid = req.body.CallSid || req.query.CallSid || `CA_${Date.now()}`;
    const from = req.body.From || req.query.From || '+1 (555) 382-9102';
    const to = req.body.To || req.query.To || process.env.TWILIO_PHONE_NUMBER || '+1 (800) 555-0199';

    // Initialize or reset active call store for live Twilio caller
    activeTwilioCallStore = {
      callSid,
      from,
      to,
      status: 'in-progress',
      startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSeconds: 0,
      callerName: from === '+1 (555) 382-9102' ? 'Eleanor Vance' : `Caller (${from})`,
      patientId: 'PAT-88231',
      transcript: [
        {
          id: `tw-msg-1`,
          sender: 'executive',
          text: 'Thank you for calling St. Jude Healthcare Customer Service. How can I assist you today?',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
      ],
      aiSuggestions: {
        intent: 'GREETING',
        confidence: 99,
        needsAuth: true,
        suggestedReplies: [
          {
            id: 'tw-sr-1',
            text: 'Good day! May I please have your full name and Date of Birth to locate your patient file?',
            type: 'formal',
            reason: 'Standard HIPAA caller verification',
          },
        ],
        suggestedQuestions: ['May I confirm your DOB and policy number?'],
        recommendedActions: [
          {
            id: 'ra-auth',
            label: 'Authenticate Patient',
            toolName: 'auth_customer',
            payload: { patientId: 'PAT-88231' },
            status: 'ready',
          },
        ],
        groundedSources: [
          {
            id: 'gs-sop',
            title: 'Patient Identification SOP 2026',
            sourceType: 'SOP',
            chunkContent: 'Verify caller identity before discussing appointments or insurance coverage.',
            confidenceScore: 0.99,
          },
        ],
        nextProbableQuestion: 'Caller will explain why they are calling.',
      },
      toolExecutions: [],
      isTwilioLive: true,
    };

    // Construct TwiML XML Response
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="Polly.Joanna-Neural" language="en-US">
        Thank you for calling St. Jude Healthcare Customer Care. My name is Alex. How can I assist you today?
    </Say>
    <Gather input="speech" action="/api/twilio/gather" speechTimeout="auto" language="en-US">
        <Say voice="Polly.Joanna-Neural" language="en-US">I am listening. Please speak now.</Say>
    </Gather>
    <Say voice="Polly.Joanna-Neural">We did not hear a response. Goodbye.</Say>
</Response>`;

    res.type("text/xml");
    res.send(twiml);
  });

  // 2. Twilio Speech Gather Webhook Endpoint (/api/twilio/gather)
  // Twilio POSTs caller's speech result here
  app.post("/api/twilio/gather", async (req, res) => {
    try {
      const speechResult = req.body.SpeechResult || req.body.UnstableSpeechResult || '';
      const callSid = req.body.CallSid || activeTwilioCallStore?.callSid || `CA_${Date.now()}`;

      if (!activeTwilioCallStore) {
        activeTwilioCallStore = {
          callSid,
          from: req.body.From || '+1 (555) 382-9102',
          to: req.body.To || '+1 (800) 555-0199',
          status: 'in-progress',
          startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          durationSeconds: 15,
          callerName: 'Eleanor Vance',
          patientId: 'PAT-88231',
          transcript: [],
          toolExecutions: [],
          isTwilioLive: true,
        };
      }

      if (speechResult) {
        // Append customer message
        const customerMsg = {
          id: `tw-c-${Date.now()}`,
          sender: 'customer' as const,
          text: speechResult,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        };
        activeTwilioCallStore.transcript.push(customerMsg);

        // Generate Copilot grounded response via Gemini 2.5 Flash
        let spokenReply = "I understand. Let me check our system right away to help you with that.";
        const ai = getGeminiClient();

        if (ai) {
          try {
            const fullTranscriptText = activeTwilioCallStore.transcript
              .map((m) => `${m.sender.toUpperCase()}: ${m.text}`)
              .join("\n");

            const prompt = `
System Role: You are a professional, empathetic Healthcare AI Call Assistant at St. Jude Health System.
Context Patient Record: Eleanor Vance, DOB: 05/14/1982, Insurance: Aetna Gold PPO, Appt: Dr. Sarah Jenkins (Cardiology, next Wed 10:00 AM).
Available SOPs: Rescheduling requires 24h notice ($0 fee). Dr. Sarah Jenkins has open slots Fri Aug 7 at 10:00 AM and 2:00 PM. Aetna copay is $25.

Live Call Transcript:
${fullTranscriptText}

Instruction:
1. Provide a concise, polite voice response (1-3 sentences maximum) suitable for speech synthesis over a phone call.
2. Directly address the caller's request (e.g. rescheduling, insurance copay, or appointment lookup).
`;

            const geminiRes = await ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: prompt,
            });

            if (geminiRes.text) {
              spokenReply = geminiRes.text.trim();
            }
          } catch (aiErr) {
            console.error("Gemini call gather error:", aiErr);
          }
        }

        // Append executive/AI spoken response
        const aiMsg = {
          id: `tw-a-${Date.now()}`,
          sender: 'executive' as const,
          text: spokenReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        };
        activeTwilioCallStore.transcript.push(aiMsg);

        // Update AI suggestions for web app display
        activeTwilioCallStore.aiSuggestions = {
          intent: speechResult.toLowerCase().includes('reschedule') ? 'APPOINTMENT_RESCHEDULE' : 'GENERAL_INQUIRY',
          confidence: 97,
          needsAuth: true,
          suggestedReplies: [
            { id: 'sr-1', text: spokenReply, type: 'empathic', reason: 'Direct grounded response' },
          ],
          suggestedQuestions: ['Would you like me to send a confirmation text?'],
          recommendedActions: [
            { id: 'ra-1', label: 'Reschedule to Fri 10:00 AM', toolName: 'reschedule_appointment', payload: { newDate: '2026-08-07', newTime: '10:00 AM' }, status: 'ready' },
            { id: 'ra-2', label: 'Verify Copay ($25)', toolName: 'get_insurance_claim', payload: { policyNumber: 'AET-994201-B' }, status: 'ready' }
          ],
          groundedSources: [
            { id: 'gs-1', title: 'St. Jude Appointment SOP 2026', sourceType: 'SOP', chunkContent: 'Appointments rescheduled 24h prior incur no fee.', confidenceScore: 0.98 }
          ],
          nextProbableQuestion: 'Will I receive a confirmation text message?'
        };

        // Respond with TwiML <Say> + <Gather> for continuous live phone conversation
        const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="Polly.Joanna-Neural" language="en-US">${spokenReply.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</Say>
    <Gather input="speech" action="/api/twilio/gather" speechTimeout="auto" language="en-US">
        <Say voice="Polly.Joanna-Neural" language="en-US">Is there anything else I can help you with today?</Say>
    </Gather>
    <Say voice="Polly.Joanna-Neural" language="en-US">Thank you for calling St. Jude Healthcare. Have a wonderful day!</Say>
</Response>`;

        res.type("text/xml");
        return res.send(twiml);
      }

      // Default TwiML if no speech detected
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Gather input="speech" action="/api/twilio/gather" speechTimeout="auto" language="en-US">
        <Say voice="Polly.Joanna-Neural" language="en-US">I am still here. Please go ahead and speak.</Say>
    </Gather>
    <Say voice="Polly.Joanna-Neural" language="en-US">Thank you for calling St. Jude Health. Goodbye!</Say>
</Response>`;

      res.type("text/xml");
      res.send(twiml);
    } catch (err) {
      console.error("Twilio gather webhook error:", err);
      res.type("text/xml");
      res.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>An error occurred. Please hold for an executive agent.</Say></Response>`);
    }
  });

  // 3. Twilio Status Callback Endpoint (/api/twilio/status)
  app.post("/api/twilio/status", (req, res) => {
    const callStatus = req.body.CallStatus;
    if (activeTwilioCallStore && (callStatus === 'completed' || callStatus === 'canceled' || callStatus === 'failed')) {
      activeTwilioCallStore.status = 'completed';
      pastTwilioCallsStore.push({ ...activeTwilioCallStore });
    }
    res.sendStatus(200);
  });

  // 4. Get Active Call API (for real-time streaming to the Web UI)
  app.get("/api/twilio/active-call", (_req, res) => {
    res.json({
      activeCall: activeTwilioCallStore,
      recentTwilioCalls: pastTwilioCallsStore,
    });
  });

  // 5. Trigger / Simulate Live Demo Call (Allows a 2nd person to join live via web or simulation)
  app.post("/api/twilio/simulate-incoming", (req, res) => {
    const { callerName, phone, initialMessage } = req.body;
    const callSid = `CA_SIM_${Date.now()}`;

    activeTwilioCallStore = {
      callSid,
      from: phone || '+1 (555) 382-9102',
      to: '+1 (800) 555-0199',
      status: 'in-progress',
      startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSeconds: 0,
      callerName: callerName || 'Eleanor Vance',
      patientId: 'PAT-88231',
      transcript: [
        {
          id: `tw-sim-1`,
          sender: 'executive',
          text: 'Thank you for calling St. Jude Health Care. My name is Alex. How can I assist you today?',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
        ...(initialMessage ? [{
          id: `tw-sim-2`,
          sender: 'customer' as const,
          text: initialMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        }] : []),
      ],
      aiSuggestions: {
        intent: 'APPOINTMENT_RESCHEDULE + INSURANCE_VERIFICATION',
        confidence: 98,
        needsAuth: true,
        suggestedReplies: [
          {
            id: 'sr-1',
            text: 'I would be glad to help you reschedule your appointment, Eleanor. Let me confirm your Date of Birth to access your chart.',
            type: 'formal',
            reason: 'HIPAA compliant authentication step',
          },
        ],
        suggestedQuestions: ['Could you verify your Date of Birth?'],
        recommendedActions: [
          {
            id: 'ra-auth',
            label: 'Authenticate Patient',
            toolName: 'auth_customer',
            payload: { patientId: 'PAT-88231' },
            status: 'ready',
          },
        ],
        groundedSources: [
          {
            id: 'gs-1',
            title: 'St. Jude Reschedule SOP 2026',
            sourceType: 'SOP',
            chunkContent: 'Appointment changes within 24h have $0 fee.',
            confidenceScore: 0.98,
          },
        ],
        nextProbableQuestion: 'What times are open on Friday?',
      },
      toolExecutions: [],
      isTwilioLive: false,
    };

    res.json({ status: "ok", activeCall: activeTwilioCallStore });
  });

  // 6. Post speaker message into active call (For 2-person live demo in UI)
  app.post("/api/twilio/speaker-message", async (req, res) => {
    try {
      const { sender, text } = req.body;
      if (!activeTwilioCallStore) {
        return res.status(400).json({ error: "No active call session. Please start a call first." });
      }

      const newMsg = {
        id: `msg-${Date.now()}`,
        sender: sender || 'customer',
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      activeTwilioCallStore.transcript.push(newMsg);

      // Trigger Gemini copilot update if customer spoke
      if (sender === 'customer') {
        const ai = getGeminiClient();
        let suggestedReplies = [];
        let spokenReply = "I can definitely help you with that right away.";

        if (ai) {
          try {
            const fullTranscriptText = activeTwilioCallStore.transcript
              .map((m) => `${m.sender.toUpperCase()}: ${m.text}`)
              .join("\n");

            const prompt = `
Context Patient Record: Eleanor Vance, DOB: 05/14/1982, Insurance: Aetna Gold PPO, Appt: Dr. Sarah Jenkins (Cardiology, next Wed 10:00 AM).
Available SOPs: Rescheduling requires 24h notice ($0 fee). Dr. Sarah Jenkins open slots Fri Aug 7 at 10:00 AM. Aetna copay is $25.

Live Conversation Transcript:
${fullTranscriptText}

Instruction: Generate a JSON response with:
1. "spokenReply": A polite 1-2 sentence response for speech.
2. "intent": Detected intent name.
3. "suggestedReplies": Array of { "id": string, "text": string, "type": "formal"|"empathic", "reason": string }.
`;

            const geminiRes = await ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: prompt,
              config: { responseMimeType: "application/json" },
            });

            if (geminiRes.text) {
              const parsed = JSON.parse(geminiRes.text);
              spokenReply = parsed.spokenReply || spokenReply;
              suggestedReplies = parsed.suggestedReplies || [];
            }
          } catch (err) {
            console.error("Gemini speaker error:", err);
          }
        }

        activeTwilioCallStore.aiSuggestions = {
          intent: 'LIVE_SPEECH_GROUNDED',
          confidence: 98,
          needsAuth: true,
          suggestedReplies: suggestedReplies.length > 0 ? suggestedReplies : [
            { id: `sr-${Date.now()}`, text: spokenReply, type: 'empathic', reason: 'Real-time speech AI suggestion' },
          ],
          suggestedQuestions: ['May I verify your DOB to proceed?'],
          recommendedActions: [
            { id: 'ra-1', label: 'Reschedule to Fri 10:00 AM', toolName: 'reschedule_appointment', payload: { newDate: '2026-08-07', newTime: '10:00 AM' }, status: 'ready' },
            { id: 'ra-2', label: 'Verify Copay ($25)', toolName: 'get_insurance_claim', payload: { policyNumber: 'AET-994201-B' }, status: 'ready' }
          ],
          groundedSources: [
            { id: 'gs-1', title: 'St. Jude Reschedule SOP 2026', sourceType: 'SOP', chunkContent: 'Appointments rescheduled 24h prior incur $0 fee.', confidenceScore: 0.98 }
          ],
          nextProbableQuestion: 'Can you send confirmation to my email?'
        };
      }

      res.json({ status: "ok", activeCall: activeTwilioCallStore });
    } catch (err) {
      res.status(500).json({ error: "Failed to post message" });
    }
  });

  // 7. End active call API
  app.post("/api/twilio/end-call", (_req, res) => {
    if (activeTwilioCallStore) {
      activeTwilioCallStore.status = 'completed';
      pastTwilioCallsStore.push({ ...activeTwilioCallStore });
      const lastCall = activeTwilioCallStore;
      activeTwilioCallStore = null;
      return res.json({ status: "ended", lastCall });
    }
    res.json({ status: "no-active-call" });
  });

  // 1. Live Copilot Suggestions API
  app.post("/api/copilot/suggest", async (req, res) => {
    try {
      const { transcript, patient, authStatus, customPrompt } = req.body;
      const ai = getGeminiClient();

      if (!transcript || transcript.length === 0) {
        return res.json({
          intent: "GREETING",
          confidence: 98,
          needsAuth: false,
          suggestedReplies: [
            {
              id: "sr-1",
              text: "Thank you for calling St. Jude Health Customer Support. My name is Alex. How can I assist you today?",
              type: "formal",
              reason: "Standard polite greeting",
            },
            {
              id: "sr-2",
              text: "Good morning! Welcome to St. Jude Customer Care. I'm Alex. How may I help you with your care today?",
              type: "empathic",
              reason: "Warm welcoming tone",
            },
          ],
          suggestedQuestions: [
            "May I please have your full name and Date of Birth to locate your record?",
            "Are you calling regarding an existing appointment or a new inquiry?",
          ],
          recommendedActions: [
            {
              id: "ra-1",
              label: "Authenticate Caller",
              toolName: "auth_customer",
              payload: { patientId: patient?.id || "PAT-88231" },
              status: "ready",
            },
          ],
          groundedSources: [
            {
              id: "gs-1",
              title: "Patient Verification SOP 2026",
              sourceType: "SOP",
              chunkContent: "Every inbound caller must be greeted professionally and verified via DOB before disclosing medical or appointment records.",
              confidenceScore: 0.96,
            },
          ],
          nextProbableQuestion: "Caller will state reason for call (appointment or insurance).",
        });
      }

      // If Gemini client is available, let's prompt Gemini 3.6 Flash
      if (ai) {
        const fullTranscriptText = transcript
          .map((m: any) => `${m.sender.toUpperCase()}: ${m.text}`)
          .join("\n");

        const systemInstruction = customPrompt || mockPromptConfig.systemPrompt;

        const patientKnown = patient?.id && patient.id !== "";
        const prompt = `
Context Patient Record:
${
  patientKnown
    ? `- Name: ${patient.name}
- Customer DB ID: ${patient.id}
- Phone: ${patient.phone}
- Policy Tier: ${patient.policyTier}
- Preferred Network: ${patient.preferredNetwork}`
    : `- Caller has not been identified yet. The human agent identifies callers via a dedicated form in the UI, not via a recommended action -- do not disclose any medical or billing details.`
}
- Auth Status: ${authStatus || "unverified"}

IMPORTANT -- caller identification in this system works ONLY by full name, disambiguated by phone
number if more than one customer shares that name. There is NO date of birth, patient ID, MRN, or
OTP verification step -- never suggest asking for those. If the caller is unidentified, the correct
suggested reply is to ask for (or confirm) their full name, and their phone number only if needed to
tell two same-named customers apart.

Live Conversation Transcript:
${fullTranscriptText}

Analyze this live conversation and generate real-time copilot assistance for the human executive.
Return JSON with:
1. intent: concise primary intent string
2. confidence: number 0 to 100
3. needsAuth: boolean (true if customer is asking for private info like lab reports/appointment changes and is unverified)
4. suggestedReplies: array of 2-3 concise response options for executive to speak (text, type: 'direct'|'empathic'|'formal', reason)
5. suggestedQuestions: array of 2-3 follow-up questions executive should ask caller
6. recommendedActions: array of action cards (id, label, toolName, payload). ONLY recommend actions if the
   Customer DB ID is known above. Available tools: get_medical_history (payload: {customerId}), get_billing_info
   (payload: {customerId}), reschedule_appointment (payload: {appointmentId, newDate, newTime}, only if an
   appointment ID is visible above), send_sms_confirmation. Never recommend identify_customer, create_customer,
   or book_appointment -- those require the agent to fill out a dedicated form in the UI and cannot be one-click
   actions. If the caller is unidentified, return an empty recommendedActions array.
7. groundedSources: array of grounded snippets from SOPs/insurance policies
8. nextProbableQuestion: predicted next question caller will ask
`;

        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: COPILOT_SUGGESTION_SCHEMA,
          },
        });

        const rawText = response.text;
        if (rawText) {
          try {
            return res.json(JSON.parse(rawText));
          } catch (parseErr) {
            console.error("Copilot suggestion JSON parse failed (likely truncated), falling back:", parseErr);
          }
        }
      }

      // Smart fallback if AI response empty or key missing
      const lastMsg = transcript[transcript.length - 1]?.text?.toLowerCase() || "";
      const isAuthNeeded = !authStatus || authStatus === "unverified";

      let intent = "GENERAL_INQUIRY";
      let suggestedReplies = [
        {
          id: "sr-1",
          text: `Certainly Ms. Vance, I can help you with that. Let me look up your account details right away.`,
          type: "empathic",
          reason: "Acknowledging caller request warmly",
        },
        {
          id: "sr-2",
          text: `I would be glad to check your schedule and insurance details. For security, may I verify your Date of Birth?`,
          type: "formal",
          reason: "Guiding security authentication",
        },
      ];
      let suggestedQuestions = [
        "May I confirm your Date of Birth (05/14/1982) and Policy Number?",
        "What date and time range works best for your rescheduled appointment?",
      ];
      let recommendedActions: Array<{ id: string; label: string; toolName: string; payload: Record<string, any>; status: string }> = [
        {
          id: "ra-auth",
          label: "Trigger Patient Authentication OTP",
          toolName: "auth_customer",
          payload: { patientId: "PAT-88231", phone: "+1 (555) 382-9102" },
          status: "ready",
        },
      ];

      if (lastMsg.includes("reschedule") || lastMsg.includes("appointment")) {
        intent = "RESCHEDULE_APPOINTMENT";
        recommendedActions.push(
          {
            id: "ra-avail",
            label: "Check Dr. Jenkins' Availability",
            toolName: "get_doctor_availability",
            payload: { doctorId: "DOC-101", doctorName: "Dr. Sarah Jenkins", specialty: "Cardiology" },
            status: "ready",
          },
          {
            id: "ra-resched",
            label: "Confirm Reschedule to Fri Aug 7, 10:00 AM",
            toolName: "reschedule_appointment",
            payload: { appointmentId: "APT-101", newDate: "2026-08-07", newTime: "10:00 AM" },
            status: "ready",
          }
        );
      }

      if (lastMsg.includes("insurance") || lastMsg.includes("copay") || lastMsg.includes("cover")) {
        intent = "INSURANCE_VERIFICATION";
        recommendedActions.push({
          id: "ra-ins",
          label: "Verify Aetna Coverage & Co-pay",
          toolName: "get_insurance_claim",
          payload: { policyNumber: "AET-994201-B", provider: "Aetna Select" },
          status: "ready",
        });
      }

      return res.json({
        intent,
        confidence: 94,
        needsAuth: isAuthNeeded,
        suggestedReplies,
        suggestedQuestions,
        recommendedActions,
        groundedSources: [
          {
            id: "gs-101",
            title: "St Jude Appointment Cancellation Policy 2026.pdf",
            sourceType: "SOP",
            chunkContent: "Section 3.2: Rescheduling notice provided >= 24 hours prior incurs $0 cancellation fee. Open slots automatically sync with EHR.",
            confidenceScore: 0.98,
          },
          {
            id: "gs-102",
            title: "Aetna Select Healthcare Coverage Guidelines 2026.pdf",
            sourceType: "Insurance Policy",
            chunkContent: "Gold PPO Premier Plan: Cardiology specialist consultations are covered at 90% in-network with a fixed $25 copay after deductible.",
            confidenceScore: 0.95,
          },
        ],
        nextProbableQuestion: "Will there be any fee for rescheduling my cardiology visit?",
      });
    } catch (err: any) {
      console.error("Error generating copilot suggestion:", err);
      res.status(500).json({ error: err.message || "Failed to generate copilot suggestion" });
    }
  });

  // 2. Tool Execution Endpoint -- real DB-backed customer/medical-history/hospital/appointment tools.
  app.post("/api/copilot/execute-tool", async (req, res) => {
    const { toolName, payload = {}, callId } = req.body;
    const startTime = Date.now();

    const attachIdentifiedCustomer = (customer: ReturnType<typeof mapCustomer>) => {
      if (callId && activeCall && activeCall.id === callId) {
        activeCall.identifiedCustomer = customer;
      }
    };

    try {
      let output: any;

      if (toolName === "identify_customer") {
        const name = String(payload.name || "").trim();
        const phone = payload.phone ? String(payload.phone).trim() : "";
        if (!name) {
          output = { found: false, candidates: [], error: "A name is required to identify a caller." };
        } else {
          const params: any[] = [name];
          let sql = `SELECT * FROM customers WHERE lower(name) = lower($1)`;
          if (phone) {
            sql += ` AND phone = $2`;
            params.push(phone);
          }
          const { rows } = await pool.query(sql, params);

          if (rows.length === 1) {
            const customer = mapCustomer(rows[0]);
            const history = await pool.query(
              `SELECT * FROM medical_history WHERE customer_id = $1 ORDER BY recorded_date DESC NULLS LAST`,
              [rows[0].id]
            );
            attachIdentifiedCustomer(customer);
            output = { found: true, customer, medicalHistory: history.rows.map(mapMedicalHistory) };
          } else if (rows.length === 0) {
            output = { found: false, needsDisambiguation: false, candidates: [] };
          } else {
            // Multiple name matches and phone didn't narrow it down -- ask the agent to disambiguate.
            output = {
              found: false,
              needsDisambiguation: true,
              candidates: rows.map((r: any) => ({
                id: r.id,
                clientId: r.client_id,
                name: r.name,
                phone: r.phone,
                location: r.location,
              })),
            };
          }
        }
      } else if (toolName === "create_customer") {
        const name = String(payload.name || "").trim();
        const phone = String(payload.phone || "").trim();
        if (!name || !phone) {
          output = { found: false, error: "Both name and phone are required to create a new customer." };
        } else {
          const clientIdResult = await pool.query(
            `SELECT 'CL' || LPAD(nextval('customers_client_id_seq')::text, 4, '0') AS client_id`
          );
          const clientId = clientIdResult.rows[0].client_id;
          const { rows } = await pool.query(
            `INSERT INTO customers (client_id, name, phone, email, location)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [clientId, name, phone, payload.email || null, payload.location || null]
          );
          const customer = mapCustomer(rows[0]);
          attachIdentifiedCustomer(customer);
          output = { found: true, customer, medicalHistory: [] };
        }
      } else if (toolName === "get_medical_history") {
        const customerId = Number(payload.customerId);
        const { rows } = await pool.query(
          `SELECT * FROM medical_history WHERE customer_id = $1 ORDER BY recorded_date DESC NULLS LAST`,
          [customerId]
        );
        output = { customerId, history: rows.map(mapMedicalHistory) };
      } else if (toolName === "get_billing_info") {
        const customerId = Number(payload.customerId);
        const { rows } = await pool.query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
        if (rows.length === 0) {
          output = { found: false, error: "Unknown customer." };
        } else {
          const c = mapCustomer(rows[0]);
          output = {
            found: true,
            customerId,
            policyTier: c.policyTier,
            sumInsured: c.sumInsured,
            preferredNetwork: c.preferredNetwork,
            lastClaimDate: c.lastClaimDate,
          };
        }
      } else if (toolName === "book_appointment") {
        const customerId = Number(payload.customerId);
        const { rows: customerRows } = await pool.query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
        if (customerRows.length === 0) {
          output = { matched: false, reason: "Unknown customer." };
        } else {
          const customer = mapCustomer(customerRows[0]);
          let specialty = String(payload.specialty || "").trim();
          if (!specialty) {
            const { rows: historyRows } = await pool.query(
              `SELECT specialty FROM medical_history
               WHERE customer_id = $1 AND specialty IS NOT NULL
               ORDER BY recorded_date DESC NULLS LAST LIMIT 1`,
              [customerId]
            );
            specialty = historyRows[0]?.specialty || "";
          }

          if (!specialty) {
            output = { matched: false, reason: "No specialty specified and none on file for this customer." };
          } else {
            // Customer location (Dubai neighborhoods) and hospital city (Abu Dhabi
            // emirate cities) don't overlap in this dataset, so rank by rating, not proximity.
            const networkFilter =
              customer.preferredNetwork === "In-Network Only" ? ` AND network_status = 'In-Network'` : "";
            const { rows: hospitalRows } = await pool.query(
              `SELECT * FROM hospitals WHERE specialty = $1${networkFilter} ORDER BY rating DESC NULLS LAST LIMIT 5`,
              [specialty]
            );

            if (hospitalRows.length === 0) {
              output = {
                matched: false,
                reason: `No ${customer.preferredNetwork === "In-Network Only" ? "in-network " : ""}hospital offers ${specialty}.`,
                specialty,
              };
            } else {
              const hospital = mapHospital(hospitalRows[0]);
              const { rows: apptRows } = await pool.query(
                `INSERT INTO appointments (customer_id, hospital_id, specialty, preferred_date, preferred_time, notes)
                 VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
                [
                  customerId,
                  hospital.id,
                  specialty,
                  payload.preferredDate || null,
                  payload.preferredTime || null,
                  payload.notes || null,
                ]
              );
              output = {
                matched: true,
                appointment: { ...mapAppointment(apptRows[0]), hospitalName: hospital.name },
                hospital,
              };
            }
          }
        }
      } else if (toolName === "reschedule_appointment") {
        const appointmentId = Number(payload.appointmentId);
        const { rows } = await pool.query(
          `UPDATE appointments SET preferred_date = $1, preferred_time = $2, status = 'Rescheduled', updated_at = now()
           WHERE id = $3 RETURNING *`,
          [payload.newDate || null, payload.newTime || null, appointmentId]
        );
        output = rows.length
          ? { success: true, appointment: mapAppointment(rows[0]) }
          : { success: false, error: "Unknown appointment." };
      } else if (toolName === "send_sms_confirmation") {
        // Cosmetic only -- no real Twilio/SMS integration wired here, still just a demo confirmation.
        output = {
          sent: true,
          recipientPhone: payload.phone || "",
          messageId: `SMS-${Math.floor(100000 + Math.random() * 900000)}`,
          content: payload.message || "Your appointment request has been confirmed.",
          dispatchedAt: new Date().toISOString(),
        };
      } else {
        output = { executed: false, toolName, error: `Unknown tool: ${toolName}` };
      }

      const latencyMs = Date.now() - startTime;
      return res.json({
        id: `exec-${Date.now()}`,
        toolName,
        status: "success",
        input: payload,
        output,
        latencyMs,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err: any) {
      console.error(`[tool] ${toolName} failed:`, err?.message || err);
      const latencyMs = Date.now() - startTime;
      return res.status(503).json({
        id: `exec-${Date.now()}`,
        toolName,
        status: "failed",
        input: payload,
        output: { error: "Database not reachable. Did you run `npm run docker:up` and `npm run db:seed`?" },
        latencyMs,
        timestamp: new Date().toLocaleTimeString(),
      });
    }
  });

  // 2b. Intent Detection -- agent-triggered classification of the live transcript into
  // one of the three supported intents. Distinct from the free-text, cosmetic
  // `suggestion.intent` produced by /api/copilot/suggest below -- this one is an
  // enum that drives real UI branching (e.g. showing the Book Appointment form).
  const INTENT_VALUES = ["appointment_booking", "billing_insurance_inquiry", "general_inquiry"] as const;

  const detectIntentHeuristically = (transcript: any[]): { intent: string; confidence: number } => {
    const text = transcript.map((m: any) => m.text || "").join(" ").toLowerCase();
    if (/reschedul|book|appointment|schedul/.test(text)) {
      return { intent: "appointment_booking", confidence: 60 };
    }
    if (/insuran|billing|claim|polic|copay|cover|premium/.test(text)) {
      return { intent: "billing_insurance_inquiry", confidence: 60 };
    }
    return { intent: "general_inquiry", confidence: 50 };
  };

  app.post("/api/copilot/detect-intent", async (req, res) => {
    const transcript = req.body?.transcript || [];
    try {
      const ai = getGeminiClient();
      if (!ai || transcript.length === 0) {
        return res.json(detectIntentHeuristically(transcript));
      }

      const fullTranscriptText = transcript.map((m: any) => `${m.sender.toUpperCase()}: ${m.text}`).join("\n");
      const response = await ai.models.generateContent({
        model: VOICE_MODEL,
        contents: `Classify the caller's primary intent from this live call transcript.\n\n${fullTranscriptText}`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: { type: Type.STRING, enum: [...INTENT_VALUES] },
              confidence: { type: Type.NUMBER },
            },
            required: ["intent", "confidence"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text);
        if ((INTENT_VALUES as readonly string[]).includes(parsed.intent)) {
          return res.json(parsed);
        }
      }
      return res.json(detectIntentHeuristically(transcript));
    } catch (err: any) {
      console.error("Intent detection failed:", err?.message || err);
      return res.json(detectIntentHeuristically(transcript));
    }
  });

  // 3. Post Call Summary API
  app.post("/api/copilot/post-call-summary", async (req, res) => {
    try {
      const { transcript, patient, toolExecutions, notes } = req.body;
      const ai = getGeminiClient();

      if (ai && transcript && transcript.length > 0) {
        const fullTranscriptText = transcript
          .map((m: any) => `${m.sender.toUpperCase()}: ${m.text}`)
          .join("\n");

        const prompt = `
Generate a structured Post-Call Healthcare CRM Summary for this call transcript:
Patient: ${patient?.name || "Eleanor Vance"}
Tools Used: ${toolExecutions?.map((t: any) => t.toolName).join(", ") || "auth_customer, reschedule_appointment"}
Executive Notes: ${notes?.join("; ") || "Patient was polite and satisfied."}

Transcript:
${fullTranscriptText}

Return JSON with fields:
- callId: string
- patientName: string
- duration: string (e.g. "4m 12s")
- primaryIntent: string
- issueSummary: string
- resolutionStatus: "Resolved" | "Follow-up Needed" | "Escalated"
- toolsInvoked: array of tool names
- groundedSourcesUsed: array of source names
- sentimentScore: number 0-100
- csatEstimate: number 1-5
- actionItems: array of string items completed
- followUpRequired: boolean
- executiveNotes: string
`;

        const response = await ai.models.generateContent({
          // flash-lite -- the free-tier daily quota for GEMINI_MODEL (flash) is
          // easily exhausted during a demo; this tier is already proven working
          // for the live voice pipeline's STT/retrieval calls.
          model: VOICE_MODEL,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                callId: { type: Type.STRING },
                patientName: { type: Type.STRING },
                duration: { type: Type.STRING },
                primaryIntent: { type: Type.STRING },
                issueSummary: { type: Type.STRING },
                resolutionStatus: { type: Type.STRING },
                toolsInvoked: { type: Type.ARRAY, items: { type: Type.STRING } },
                groundedSourcesUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
                sentimentScore: { type: Type.NUMBER },
                csatEstimate: { type: Type.NUMBER },
                actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
                followUpRequired: { type: Type.BOOLEAN },
                executiveNotes: { type: Type.STRING },
              },
              required: [
                "callId",
                "patientName",
                "primaryIntent",
                "issueSummary",
                "resolutionStatus",
                "toolsInvoked",
                "sentimentScore",
                "csatEstimate",
                "actionItems",
                "followUpRequired",
              ],
            },
          },
        });

        if (response.text) {
          return res.json(JSON.parse(response.text));
        }
      }

      // Default fallback post-call summary
      return res.json({
        callId: `CALL-${Date.now().toString().slice(-4)}`,
        patientName: patient?.name || "Eleanor Vance",
        duration: "3m 45s",
        primaryIntent: "Appointment Reschedule & Insurance Verification",
        issueSummary: "Caller requested to reschedule Cardiology consultation with Dr. Sarah Jenkins and verified Aetna Gold PPO co-pay coverage.",
        resolutionStatus: "Resolved",
        toolsInvoked: ["auth_customer", "get_insurance_claim", "reschedule_appointment", "send_sms_confirmation"],
        groundedSourcesUsed: ["St_Jude_Appointment_Cancellation_Policy_2026.pdf", "Aetna_Select_Healthcare_Coverage_Guidelines_2026.pdf"],
        sentimentScore: 96,
        csatEstimate: 5,
        actionItems: [
          "Caller authenticated via DOB and phone OTP.",
          "Appointment moved to Friday Aug 7, 2026 at 10:00 AM.",
          "Copay confirmed at $25. Confirmation SMS sent to caller.",
        ],
        followUpRequired: false,
        executiveNotes: "Smooth call. Caller thanked copilot-assisted executive for fast service.",
      });
    } catch (err: any) {
      console.error("Error generating post call summary:", err);
      res.status(500).json({ error: "Failed to generate post-call summary" });
    }
  });

  // 4. RAG Vector Search Test API
  app.post("/api/knowledge/rag-search", async (req, res) => {
    try {
      const { query, strategy } = req.body;
      return res.json(await runRagSearch(query, strategy));
    } catch (err) {
      res.status(500).json({ error: "RAG search failed" });
    }
  });

  // 5. Knowledge Graph API
  app.get("/api/knowledge/graph", (_req, res) => {
    res.json({
      nodes: mockGraphNodes,
      edges: mockGraphEdges,
    });
  });

  // --- TWO-PARTY CALL SESSION (customer <-> human agent) ---
  // A customer initiates a call; a human agent discovers it by polling and accepts
  // it. Only after both have accepted does either side start streaming mic audio.

  app.post("/api/call/initiate", (_req, res) => {
    if (activeCall && activeCall.status !== "ended") {
      return res.status(409).json({ error: "A call is already in progress." });
    }
    activeCall = {
      id: `call-${Date.now()}`,
      status: "ringing",
      transcript: [],
      customerWs: null,
      agentWs: null,
      customerChunks: [],
      customerBytes: 0,
      agentChunks: [],
      agentBytes: 0,
      customerBusy: false,
      agentBusy: false,
      identifiedCustomer: null,
    };
    console.log(`[call] initiated ${activeCall.id}`);
    res.json({ callId: activeCall.id });
  });

  // Agent polls this every 2-3s (mirrors the existing /api/twilio/config poll pattern).
  app.get("/api/call/pending", (_req, res) => {
    if (activeCall && activeCall.status === "ringing") {
      return res.json({ callId: activeCall.id, status: activeCall.status });
    }
    res.json({ callId: null });
  });

  app.post("/api/call/accept", (req, res) => {
    const { callId } = req.body;
    if (!activeCall || activeCall.id !== callId) {
      return res.status(404).json({ error: "No such call." });
    }
    activeCall.status = "active";
    console.log(`[call] accepted ${callId}`);
    res.json({ ok: true });
  });

  app.post("/api/call/reject", (req, res) => {
    const { callId } = req.body;
    if (!activeCall || activeCall.id !== callId || activeCall.status !== "ringing") {
      return res.status(404).json({ error: "No such call." });
    }
    const rejectedCall = activeCall;
    sendJson(rejectedCall.customerWs, { type: "rejected" });
    rejectedCall.customerWs?.close();
    activeCall = null;
    console.log(`[call] rejected ${callId}`);
    res.json({ ok: true });
  });

  app.post("/api/call/end", (req, res) => {
    const { callId } = req.body;
    if (activeCall && activeCall.id === callId) {
      const endedCall = activeCall;
      endedCall.status = "ended";
      sendJson(endedCall.customerWs, { type: "ended" });
      sendJson(endedCall.agentWs, { type: "ended" });
      endedCall.customerWs?.close();
      endedCall.agentWs?.close();
      activeCall = null;
      console.log(`[call] ended ${callId}`);
      return res.json({ ok: true, transcript: endedCall.transcript });
    }
    res.json({ ok: true, transcript: [] });
  });

  // --- REAL-TIME VOICE SOCKET (/ws/voice) ---
  // Both parties connect to ws://.../ws/voice?callId=...&role=customer|agent. Raw
  // mono PCM16@16kHz binary frames from either side are relayed live to the other
  // party (so each side hears the other in real time) AND buffered per-role for
  // VAD-triggered STT, which grounds a shared live transcript. Customer utterances
  // additionally trigger a RAG + LLM copilot suggestion sent to the agent only --
  // the agent speaks their own real reply, there is no AI-synthesized voice here.

  const MAX_UTTERANCE_BYTES = VOICE_SAMPLE_RATE * 2 * 30; // ~30s, keeps inline data small

  const wss = new WebSocketServer({ noServer: true });

  const otherRole = (role: CallRole): CallRole => (role === "customer" ? "agent" : "customer");

  const wsFor = (call: CallSession, role: CallRole) =>
    role === "customer" ? call.customerWs : call.agentWs;

  const setWsFor = (call: CallSession, role: CallRole, ws: WebSocket | null) => {
    if (role === "customer") call.customerWs = ws;
    else call.agentWs = ws;
  };

  const chunksFor = (call: CallSession, role: CallRole) =>
    role === "customer" ? call.customerChunks : call.agentChunks;

  const bytesFor = (call: CallSession, role: CallRole) =>
    role === "customer" ? call.customerBytes : call.agentBytes;

  const setBufferFor = (call: CallSession, role: CallRole, chunks: Buffer[], bytes: number) => {
    if (role === "customer") { call.customerChunks = chunks; call.customerBytes = bytes; }
    else { call.agentChunks = chunks; call.agentBytes = bytes; }
  };

  const isBusyFor = (call: CallSession, role: CallRole) =>
    role === "customer" ? call.customerBusy : call.agentBusy;

  const setBusyFor = (call: CallSession, role: CallRole, busy: boolean) => {
    if (role === "customer") call.customerBusy = busy;
    else call.agentBusy = busy;
  };

  // Local "retrieval" for the live call pipeline -- no embeddings/vector DB in
  // this PoC, just the same small fixed corpus runRagSearch's fallback already
  // used, scored by keyword overlap against the transcribed text instead of
  // spending a whole Gemini round-trip asking the model to simulate a search
  // over that same fixed corpus.
  const LOCAL_DOCUMENT_CORPUS = [
    {
      documentTitle: "St_Jude_Appointment_Cancellation_Policy_2026.pdf",
      chunkText:
        "Patients may reschedule or cancel appointments up to 24 hours in advance without incurring any penalty or fee. Rescheduling requests made within 24 hours are subject to a $25 administrative fee unless waived by clinical supervisor.",
      category: "Hospital SOPs",
      pageNumber: 4,
      keywords: ["reschedule", "cancel", "cancellation", "appointment", "fee", "notice", "policy"],
    },
    {
      documentTitle: "PureHealth_Policy_Tiers_and_Network_Coverage_2026.pdf",
      chunkText:
        "Coverage depends on the customer's Policy Tier (Basic, Standard, or Premium) and Sum Insured. Preferred Network is either 'In-Network Only' (in-network hospitals only) or 'Any Hospital' (in- and out-of-network). Always confirm these values from the caller's own record -- never assume a specific insurer, copay, or deductible amount that isn't on file for them.",
      category: "Insurance Policies",
      pageNumber: 12,
      keywords: ["insurance", "coverage", "covered", "copay", "co-pay", "policy", "tier", "sum insured", "deductible", "network", "plan"],
    },
    {
      documentTitle: "PureHealth_Appointment_Booking_SOP_2026.pdf",
      chunkText:
        "Appointments are booked at the hospital level, matched by medical specialty and the customer's preferred network setting, ranked by hospital rating. Specific physician assignment happens on-site at the hospital, not at booking time. If no in-network hospital offers the needed specialty, tell the caller and offer to check a different specialty or an out-of-network option.",
      category: "Scheduling",
      pageNumber: 1,
      keywords: ["book", "booking", "schedule", "availability", "available", "slot", "appointment", "specialty", "hospital"],
    },
    {
      documentTitle: "PureHealth_Caller_Identification_Standard.docx",
      chunkText:
        "Representatives must verify a caller by full name, and by phone number if more than one customer shares that name. There is no date of birth, patient ID, MRN, or OTP verification step in this system. If the name doesn't match any customer on file, treat the caller as a new customer and collect name + phone to create a record.",
      category: "Compliance",
      pageNumber: 2,
      keywords: ["authenticate", "authentication", "verify", "identity", "identify", "hipaa", "security", "name", "phone", "new customer"],
    },
  ];

  const localDocumentSearch = (query: string): { results: any[] } => {
    const q = query.toLowerCase();
    const scored = LOCAL_DOCUMENT_CORPUS.map((doc) => ({
      doc,
      score: doc.keywords.reduce((n, kw) => (q.includes(kw) ? n + 1 : n), 0),
    }));

    const matched = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
    const top = (matched.length ? matched : scored).slice(0, 3);

    return {
      results: top.map(({ doc, score }, i) => ({
        documentTitle: doc.documentTitle,
        chunkText: doc.chunkText,
        relevanceScore: matched.length ? Math.min(0.99, 0.75 + score * 0.08) : 0.5 - i * 0.05,
        category: doc.category,
        pageNumber: doc.pageNumber,
      })),
    };
  };

  // Same prompt/schema shape as POST /api/copilot/suggest, grounded on the chunks
  // localDocumentSearch returned for this customer utterance, so the agent's
  // existing Copilot panel (LiveCallScreen.tsx) renders it with zero UI changes.
  const generateAgentSuggestion = async (call: CallSession, retrieved: any[]) => {
    const fallback = {
      intent: "GENERAL_INQUIRY",
      confidence: 70,
      needsAuth: true,
      suggestedReplies: [],
      suggestedQuestions: [],
      recommendedActions: [],
      groundedSources: [],
      nextProbableQuestion: "",
    };

    const ai = getGeminiClient();
    if (!ai) return fallback;

    const fullTranscriptText = call.transcript
      .map((m) => `${m.sender.toUpperCase()}: ${m.text}`)
      .join("\n");

    const groundingText = retrieved.length
      ? retrieved.map((r, i) => `[${i + 1}] ${r.documentTitle}: ${r.chunkText}`).join("\n")
      : "(no documents retrieved)";

    const patientContext = call.identifiedCustomer
      ? `- Name: ${call.identifiedCustomer.name}
- Customer DB ID: ${call.identifiedCustomer.id}
- Client ID: ${call.identifiedCustomer.clientId}
- Phone: ${call.identifiedCustomer.phone}
- Policy Tier: ${call.identifiedCustomer.policyTier}
- Preferred Network: ${call.identifiedCustomer.preferredNetwork}`
      : `- Caller has not been identified yet. The human agent identifies callers via a dedicated form in the UI, not via a recommended action -- do not disclose any medical or billing details.`;

    const prompt = `
Context Patient Record:
${patientContext}

IMPORTANT -- caller identification in this system works ONLY by full name, disambiguated by phone
number if more than one customer shares that name. There is NO date of birth, patient ID, MRN, or
OTP verification step -- never suggest asking for those. If the caller is unidentified, the correct
suggested reply is to ask for (or confirm) their full name, and their phone number only if needed to
tell two same-named customers apart.

Retrieved Knowledge Base Chunks (general policy/SOP reference material ONLY -- these describe how
PureHealth's policies work in general, they are NEVER facts about this specific caller. Do not say or
imply the caller already has a given doctor, appointment, diagnosis, or insurance plan unless that
exact fact is present in the Context Patient Record above):
${groundingText}

Live Conversation Transcript:
${fullTranscriptText}

Analyze this live conversation and generate real-time copilot assistance for the human executive.
Return JSON with:
1. intent: concise primary intent string
2. confidence: number 0 to 100
3. suggestedReplies: array of 2-3 concise response options for executive to speak (text, type: 'direct'|'empathic'|'formal', reason)
4. recommendedActions: array of action cards (id, label, toolName, payload). ONLY recommend actions if the
   Customer DB ID is known above. Available tools: get_medical_history (payload: {customerId}), get_billing_info
   (payload: {customerId}), reschedule_appointment (payload: {appointmentId, newDate, newTime}, only if an
   appointment ID is visible above), send_sms_confirmation. Never recommend identify_customer, create_customer,
   or book_appointment -- those require the agent to fill out a dedicated form in the UI and cannot be one-click
   actions. If the caller is unidentified, return an empty recommendedActions array.
5. groundedSources: array of grounded snippets from the retrieved chunks above
`;

    try {
      const response = await ai.models.generateContent({
        // flash-lite -- see note on the post-call-summary call above.
        model: VOICE_MODEL,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: VOICE_SUGGESTION_SCHEMA,
        },
      });
      if (response.text) {
        const parsed = JSON.parse(response.text);
        // Backfill the fields we stopped asking Gemini to generate so the
        // client-side AISuggestion shape is unchanged.
        return { needsAuth: false, suggestedQuestions: [], nextProbableQuestion: "", ...parsed };
      }
    } catch (err) {
      console.error("[call] suggestion generation failed:", err);
    }
    return fallback;
  };

  const handleUtterance = async (call: CallSession, role: CallRole) => {
    const chunks = chunksFor(call, role);
    const pcm = Buffer.concat(chunks);
    setBufferFor(call, role, [], 0);

    const selfWs = wsFor(call, role);
    const otherWs = wsFor(call, otherRole(role));

    // Ignore blips shorter than ~250ms of audio
    if (pcm.length < VOICE_SAMPLE_RATE * 2 * 0.25) {
      sendJson(selfWs, { type: "idle" });
      return;
    }

    setBusyFor(call, role, true);
    const t0 = Date.now();
    let spoken: string | null = null;

    try {
      sendJson(selfWs, { type: "stage", stage: "transcribing" });
      spoken = await transcribeAudio(pcmToWav(pcm));
      const sttMs = Date.now() - t0;

      if (!spoken) {
        console.log(`[call] ${role} no speech detected (stt ${sttMs}ms)`);
        return;
      }

      const sender = role === "customer" ? "customer" : "executive";
      call.transcript.push({ sender, text: spoken });
      sendJson(selfWs, { type: "stt", sender, text: spoken });
      sendJson(otherWs, { type: "stt", sender, text: spoken });

      if (role !== "customer") {
        console.log(`[call] agent turn ok | stt ${sttMs}ms | "${spoken.slice(0, 60)}"`);
      }
    } catch (err: any) {
      console.error(`[call] ${role} turn failed:`, err?.message || err);
      sendJson(selfWs, { type: "error", message: err?.message || "Voice pipeline failed" });
      setBusyFor(call, role, false);
      sendJson(selfWs, { type: "idle" });
      return;
    }

    // Release this speaker's mic (client-side capture is gated on 'listening'
    // state, so this must happen right away) as soon as their own speech is
    // transcribed. Knowledge retrieval + Gemini suggestion generation below is
    // purely for the OTHER party's copilot panel -- it must not hold this
    // speaker's line "on hold" for however long that round-trip takes.
    setBusyFor(call, role, false);
    sendJson(selfWs, { type: "idle" });

    if (role !== "customer" || !spoken) return;

    try {
      const tRagStart = Date.now();
      const { results } = localDocumentSearch(spoken);
      const tRag = Date.now();

      const suggestion = await generateAgentSuggestion(call, results);
      const tLlm = Date.now();

      sendJson(otherWs, { type: "suggestion", suggestion });

      console.log(
        `[call] customer turn ok | retrieval ${tRag - tRagStart}ms (local) | ` +
          `suggestion ${tLlm - tRag}ms | "${spoken.slice(0, 60)}"`,
      );
    } catch (err: any) {
      console.error(`[call] suggestion generation failed:`, err?.message || err);
    }
  };

  wss.on("connection", (ws: WebSocket, req) => {
    const url = new URL(req.url || "/", "http://localhost");
    const callId = url.searchParams.get("callId");
    const role = url.searchParams.get("role") as CallRole | null;

    if (!callId || (role !== "customer" && role !== "agent")) {
      sendJson(ws, { type: "error", message: "Missing or invalid callId/role." });
      ws.close();
      return;
    }

    if (!activeCall || activeCall.id !== callId) {
      sendJson(ws, { type: "error", message: "This call no longer exists." });
      ws.close();
      return;
    }

    const call = activeCall;

    if (wsFor(call, role)) {
      sendJson(ws, { type: "error", message: `${role === "agent" ? "An" : "A"} ${role} is already connected to this call.` });
      ws.close();
      return;
    }

    setWsFor(call, role, ws);
    console.log(`[call] ${role} joined ${call.id}`);
    sendJson(ws, { type: "joined", role });

    if (call.customerWs && call.agentWs) {
      call.status = "active";
      sendJson(call.customerWs, { type: "call_active" });
      sendJson(call.agentWs, { type: "call_active" });
      console.log(`[call] both parties connected, ${call.id} active`);
    }

    ws.on("message", (data: Buffer, isBinary: boolean) => {
      if (!activeCall || activeCall.id !== call.id) return; // call ended mid-flight

      if (isBinary) {
        // 1. Relay live to the other party immediately, for real-time listening.
        const other = wsFor(call, otherRole(role));
        if (other && other.readyState === other.OPEN) other.send(data);

        // 2. Buffer for this role's own VAD-triggered STT.
        if (isBusyFor(call, role)) return;
        const bytes = bytesFor(call, role);
        if (bytes + data.length > MAX_UTTERANCE_BYTES) return;
        const chunks = chunksFor(call, role);
        chunks.push(data);
        setBufferFor(call, role, chunks, bytes + data.length);
        return;
      }

      let msg: any;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === "end_utterance") {
        if (isBusyFor(call, role)) return;
        void handleUtterance(call, role);
        return;
      }

      if (msg.type === "stop") {
        setBufferFor(call, role, [], 0);
      }
    });

    ws.on("close", () => {
      console.log(`[call] ${role} disconnected from ${call.id}`);
      // A dropped socket (tab closed, network loss, crash) is just as final as an
      // explicit /api/call/end -- without this the other party's screen would be
      // left "live" forever with no way to know the call is actually over.
      if (activeCall === call && call.status !== "ended") {
        call.status = "ended";
        setWsFor(call, role, null);
        const other = wsFor(call, otherRole(role));
        sendJson(other, { type: "peer_disconnected" });
        other?.close();
        activeCall = null;
      }
    });

    ws.on("error", (err) => console.error(`[call] ${role} socket error:`, err.message));
  });

  // Path-gated so Vite's own HMR socket is never touched.
  httpServer.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    if (pathname !== "/ws/voice") return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Healthcare AI Copilot server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server startup error:", err);
  process.exit(1);
});
