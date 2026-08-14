import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneCall,
  Radio,
  Copy,
  Check,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Play,
  Send,
  Phone,
  PhoneOff,
  Sparkles,
  Zap,
  Code,
  ShieldCheck,
  Globe,
  Settings,
  RefreshCw,
  Info,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export const TwilioCallCenter: React.FC = () => {
  // Twilio Server Configuration State
  const [twilioConfig, setTwilioConfig] = useState<{
    webhookVoiceUrl: string;
    webhookGatherUrl: string;
    webhookStatusUrl: string;
    accountSidConfigured: boolean;
    authTokenConfigured: boolean;
    phoneNumberConfigured: string;
    hasActiveCall: boolean;
    activeCallDetails: any;
  }>({
    webhookVoiceUrl: `${window.location.origin}/api/twilio/voice`,
    webhookGatherUrl: `${window.location.origin}/api/twilio/gather`,
    webhookStatusUrl: `${window.location.origin}/api/twilio/status`,
    accountSidConfigured: false,
    authTokenConfigured: false,
    phoneNumberConfigured: '+1 (800) 555-0199',
    hasActiveCall: false,
    activeCallDetails: null,
  });

  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Active Call State
  const [activeCall, setActiveCall] = useState<any>(null);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(false);
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(true);

  // Microphone Speech Recognition State
  const [isRecordingCaller, setIsRecordingCaller] = useState<boolean>(false);
  const [isRecordingAgent, setIsRecordingAgent] = useState<boolean>(false);
  const [callerInputText, setCallerInputText] = useState<string>('');
  const [agentInputText, setAgentInputText] = useState<string>('');

  // TwiML Inspector State
  const [inspectTwiml, setInspectTwiml] = useState<string>(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="Polly.Joanna-Neural" language="en-US">
        Thank you for calling PureHealth Healthcare Customer Care. My name is Alex. How can I assist you today?
    </Say>
    <Gather input="speech" action="/api/twilio/gather" speechTimeout="auto" language="en-US">
        <Say voice="Polly.Joanna-Neural">I am listening. Please speak now.</Say>
    </Gather>
</Response>`);

  const recognitionRef = useRef<any>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  // Fetch Config and Poll Active Call
  const fetchTwilioConfig = async () => {
    try {
      const res = await fetch('/api/twilio/config');
      const data = await res.json();
      setTwilioConfig(data);
      if (data.activeCallDetails) {
        setActiveCall(data.activeCallDetails);
      }
    } catch (err) {
      console.error('Failed to fetch twilio config:', err);
    }
  };

  useEffect(() => {
    fetchTwilioConfig();
    const interval = setInterval(fetchTwilioConfig, 3000);
    return () => clearInterval(interval);
  }, []);

  // Timer for active call
  useEffect(() => {
    let timer: any;
    if (activeCall && activeCall.status === 'in-progress') {
      timer = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setCallDuration(0);
    }
    return () => clearInterval(timer);
  }, [activeCall]);

  // Scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeCall?.transcript]);

  // Copy helper
  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedUrl(label);
    setTimeout(() => setCopiedUrl(null), 2500);
  };

  // Text-To-Speech Output helper
  const speakText = (text: string) => {
    if (!ttsEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel(); // clear previous
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  // Web Speech Recognition for Caller Microphone
  const startCallerSpeechRecognition = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Browser Speech Recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.');
      return;
    }

    if (isRecordingCaller) {
      recognitionRef.current?.stop();
      setIsRecordingCaller(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setIsRecordingCaller(true);
    };

    recognition.onresult = (event: any) => {
      const transcriptStr = Array.from(event.results)
        .map((result: any) => result[0].transcript)
        .join('');
      setCallerInputText(transcriptStr);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsRecordingCaller(false);
    };

    recognition.onend = () => {
      setIsRecordingCaller(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  // Start / Simulate Incoming Demo Call
  const handleStartIncomingDemoCall = async () => {
    try {
      const res = await fetch('/api/twilio/simulate-incoming', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callerName: 'Eleanor Vance',
          phone: '+1 (555) 382-9102',
          initialMessage: 'Hi, I need to move my cardiology appointment with Dr. Sarah Jenkins to Friday morning.',
        }),
      });
      const data = await res.json();
      setActiveCall(data.activeCall);
      speakText("Thank you for calling PureHealth Healthcare Customer Service. My name is Alex. How can I assist you today?");
    } catch (err) {
      console.error('Error starting demo call:', err);
    }
  };

  // Submit Caller Speech
  const handleSendCallerSpeech = async (overrideText?: string) => {
    const textToSend = overrideText || callerInputText;
    if (!textToSend.trim()) return;

    try {
      const res = await fetch('/api/twilio/speaker-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: 'customer',
          text: textToSend,
        }),
      });
      const data = await res.json();
      setActiveCall(data.activeCall);
      setCallerInputText('');

      // Speak AI Copilot response if available
      if (data.activeCall?.aiSuggestions?.suggestedReplies?.[0]?.text) {
        const spoken = data.activeCall.aiSuggestions.suggestedReplies[0].text;
        speakText(spoken);

        // Update TwiML Inspector code
        setInspectTwiml(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="Polly.Joanna-Neural" language="en-US">
        ${spoken.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}
    </Say>
    <Gather input="speech" action="/api/twilio/gather" speechTimeout="auto" language="en-US">
        <Say voice="Polly.Joanna-Neural">Is there anything else I can assist you with?</Say>
    </Gather>
</Response>`);
      }
    } catch (err) {
      console.error('Error posting caller message:', err);
    }
  };

  // Submit Executive Agent Speech / Action
  const handleSendAgentSpeech = async (overrideText?: string) => {
    const textToSend = overrideText || agentInputText;
    if (!textToSend.trim()) return;

    try {
      const res = await fetch('/api/twilio/speaker-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: 'executive',
          text: textToSend,
        }),
      });
      const data = await res.json();
      setActiveCall(data.activeCall);
      setAgentInputText('');
      speakText(textToSend);
    } catch (err) {
      console.error('Error posting agent message:', err);
    }
  };

  // End Call Session
  const handleEndCall = async () => {
    try {
      await fetch('/api/twilio/end-call', { method: 'POST' });
      setActiveCall(null);
      window.speechSynthesis.cancel();
    } catch (err) {
      console.error('Error ending call:', err);
    }
  };

  const formatSeconds = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6 bg-[#F8F9FA] text-slate-800 min-h-screen font-sans">
      {/* Top Header & Badge */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200/60">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200">
              PureHealth Webhook Integration
            </span>
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 flex items-center gap-1">
              <Radio className="w-3 h-3 text-slate-800 animate-pulse" /> Live Call Room
            </span>
          </div>
          <h2 className="text-2xl font-light text-slate-900 flex items-center gap-2">
            <PhoneCall className="w-6 h-6 text-slate-800" />
            Twilio Live Call Center & Webhook Demo
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Test inbound phone calls from Twilio numbers or run an interactive 2-person live voice conversation with PureHealth AI Copilot.
          </p>
        </div>

        {/* Call Actions */}
        <div className="flex items-center gap-3">
          {!activeCall ? (
            <button
              onClick={handleStartIncomingDemoCall}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-2xl shadow-xs flex items-center gap-2 transition-all"
            >
              <Phone className="w-4 h-4 text-white" />
              Start Live 2-Person Call Demo
            </button>
          ) : (
            <button
              onClick={handleEndCall}
              className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-2xl shadow-xs flex items-center gap-2 transition-all"
            >
              <PhoneOff className="w-4 h-4" />
              Hang Up Active Call ({formatSeconds(callDuration)})
            </button>
          )}
        </div>
      </div>

      {/* TWILIO WEBHOOK CONFIGURATION BANNER */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-700" />
            <h3 className="font-bold text-sm text-slate-900">Twilio Voice Webhook Credentials & Endpoints</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-slate-500">
              Twilio Account: <span className="text-slate-900 font-bold">Ready</span>
            </span>
            <button
              onClick={fetchTwilioConfig}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
              title="Refresh Twilio Status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Voice Webhook URL */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-slate-700" />
                Twilio Voice Webhook URL (TwiML Endpoint)
              </span>
              <span className="bg-slate-100 text-slate-800 text-[9px] px-2 py-0.5 rounded font-bold border border-slate-200">
                HTTP POST / GET
              </span>
            </div>
            <div className="flex items-center justify-between bg-white p-2 rounded-lg border border-slate-200 font-mono text-[11px] text-slate-900">
              <span className="truncate max-w-[320px]">{twilioConfig.webhookVoiceUrl}</span>
              <button
                onClick={() => handleCopy(twilioConfig.webhookVoiceUrl, 'voice')}
                className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded flex items-center gap-1 text-[10px]"
              >
                {copiedUrl === 'voice' ? <Check className="w-3 h-3 text-slate-800" /> : <Copy className="w-3 h-3" />}
                {copiedUrl === 'voice' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Configure this exact URL under your Twilio Phone Number &gt; Voice &amp; Fax &gt; "A CALL COMES IN" field.
            </p>
          </div>

          {/* Speech Gather URL */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-slate-700" />
                Twilio Speech Gather Processing Endpoint
              </span>
              <span className="bg-slate-100 text-slate-800 text-[9px] px-2 py-0.5 rounded font-bold border border-slate-200">
                AI Speech to Text
              </span>
            </div>
            <div className="flex items-center justify-between bg-white p-2 rounded-lg border border-slate-200 font-mono text-[11px] text-slate-900">
              <span className="truncate max-w-[320px]">{twilioConfig.webhookGatherUrl}</span>
              <button
                onClick={() => handleCopy(twilioConfig.webhookGatherUrl, 'gather')}
                className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded flex items-center gap-1 text-[10px]"
              >
                {copiedUrl === 'gather' ? <Check className="w-3 h-3 text-slate-800" /> : <Copy className="w-3 h-3" />}
                {copiedUrl === 'gather' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Twilio automatically sends speech transcription payloads here for instant Gemini AI copilot responses.
            </p>
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN LIVE CALL ROOM & TWIML INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: LIVE 2-PERSON VOICE CONVERSATION ROOM (7 COLS) */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-2xs flex flex-col justify-between min-h-[500px]">
          <div>
            {/* Call Status Top Bar */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className={`w-3 h-3 rounded-full ${activeCall ? 'bg-slate-800 animate-ping' : 'bg-slate-300'}`} />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    {activeCall ? `Live Voice Call Session — ${activeCall.callerName}` : 'No Active Call — Ready for Incoming Demo'}
                  </h3>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {activeCall ? `Call SID: ${activeCall.callSid} • Started ${activeCall.startTime}` : 'Click "Start Live 2-Person Call Demo" or call the Twilio Webhook URL'}
                  </div>
                </div>
              </div>

              {/* TTS Voice Toggle */}
              <button
                onClick={() => setTtsEnabled(!ttsEnabled)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  ttsEnabled
                    ? 'bg-slate-900 border-slate-800 text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-500'
                }`}
                title="Toggle Text to Speech Audio Output"
              >
                {ttsEnabled ? <Volume2 className="w-3.5 h-3.5 text-white" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                <span>Voice Output {ttsEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Transcript Messages Container */}
            <div className="py-4 space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {!activeCall ? (
                <div className="text-center py-16 space-y-3">
                  <PhoneCall className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="text-slate-500 text-xs font-semibold">Ready to receive incoming Twilio call or browser voice demo.</div>
                  <button
                    onClick={handleStartIncomingDemoCall}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs"
                  >
                    Simulate Incoming Call Demo Now
                  </button>
                </div>
              ) : (
                activeCall.transcript.map((msg: any) => {
                  const isCust = msg.sender === 'customer';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isCust ? 'items-start' : 'items-end'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 text-[10px] text-slate-400">
                        <span className="font-bold uppercase tracking-wider text-slate-600">
                          {isCust ? `Caller / Patient (${activeCall.callerName})` : 'Executive Agent + Copilot'}
                        </span>
                        <span>• {msg.timestamp}</span>
                      </div>

                      <div
                        className={`max-w-[85%] p-3 rounded-2xl text-xs leading-relaxed shadow-2xs ${
                          isCust
                            ? 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-none'
                            : 'bg-slate-900 text-white rounded-tr-none font-medium'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>

          {/* TWO-PERSON DUAL SPEAKING CONTROL CONTROLS */}
          {activeCall && (
            <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
              {/* PERSON 1: CALLER / PATIENT SPEECH INPUT */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                  <span className="flex items-center gap-1.5 text-slate-800">
                    <Phone className="w-3.5 h-3.5 text-amber-600" />
                    Person 1: Speak as Caller / Patient ({activeCall.callerName})
                  </span>
                  <span className="text-[10px] text-slate-400">Uses Microphone or Type</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={startCallerSpeechRecognition}
                    className={`p-2.5 rounded-xl border flex items-center gap-1.5 font-bold text-xs transition-all ${
                      isRecordingCaller
                        ? 'bg-rose-50 text-rose-700 border-rose-300 animate-pulse'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 shadow-2xs'
                    }`}
                  >
                    <Mic className="w-4 h-4 text-amber-600" />
                    <span>{isRecordingCaller ? 'Listening...' : 'Hold & Speak Mic'}</span>
                  </button>

                  <input
                    type="text"
                    placeholder="Or type caller statement (e.g. 'What is my copay for cardiology?')..."
                    value={callerInputText}
                    onChange={(e) => setCallerInputText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendCallerSpeech()}
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-amber-500 shadow-2xs"
                  />

                  <button
                    onClick={() => handleSendCallerSpeech()}
                    className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1 shadow-2xs"
                  >
                    <Send className="w-3.5 h-3.5" /> Speak
                  </button>
                </div>

                {/* Quick Preset Prompts for Person 1 */}
                <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                  <span className="text-[10px] text-slate-400 uppercase font-bold shrink-0">Presets:</span>
                  {[
                    "I want to move my appointment with Dr. Jenkins to Friday at 10 AM.",
                    "Can you tell me if my Aetna Select Gold PPO covers cardiology?",
                    "Could you text me the appointment confirmation to my cell?",
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendCallerSpeech(preset)}
                      className="px-2 py-0.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded text-[10px] whitespace-nowrap shadow-2xs"
                    >
                      "{preset.substring(0, 32)}..."
                    </button>
                  ))}
                </div>
              </div>

              {/* PERSON 2: EXECUTIVE AGENT SPEECH INPUT */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                  <span className="flex items-center gap-1.5 text-slate-900">
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-700" />
                    Person 2: Speak / Adopt Copilot Response as Executive
                  </span>
                  <span className="text-[10px] text-slate-700 font-semibold">AI Grounded RAG Suggestions</span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Type executive reply or click AI Copilot recommendation on the right..."
                    value={agentInputText}
                    onChange={(e) => setAgentInputText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendAgentSpeech()}
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-slate-800 shadow-2xs"
                  />

                  <button
                    onClick={() => handleSendAgentSpeech()}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-2xs"
                  >
                    <Send className="w-3.5 h-3.5" /> Respond
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: TWIML XML GENERATOR & GROUNDED COPILOT RECS (5 COLS) */}
        <div className="lg:col-span-5 space-y-4 text-xs">
          {/* Grounded Copilot Suggestions Box */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-700 animate-pulse" />
                Live Copilot Grounded Recommendations
              </h3>
              <span className="text-[10px] font-mono text-slate-800 bg-slate-100 px-2 py-0.5 rounded font-bold border border-slate-200">
                Gemini 2.5 Flash
              </span>
            </div>

            {activeCall?.aiSuggestions ? (
              <div className="space-y-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Detected Intent</span>
                  <div className="font-bold text-slate-900 text-xs">{activeCall.aiSuggestions.intent}</div>
                </div>

                {/* Suggested Replies */}
                <div className="space-y-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Suggested Speech Replies (1-Click Speak)</span>
                  {activeCall.aiSuggestions.suggestedReplies.map((reply: any) => (
                    <div
                      key={reply.id}
                      onClick={() => handleSendAgentSpeech(reply.text)}
                      className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl cursor-pointer transition-all space-y-1 group"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold text-slate-900">Adopt Suggested Response</span>
                        <span className="text-slate-600 group-hover:text-slate-900 transition-colors">Click to speak →</span>
                      </div>
                      <p className="text-slate-800 text-xs leading-relaxed">{reply.text}</p>
                    </div>
                  ))}
                </div>

                {/* Recommended Tools */}
                <div className="space-y-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Recommended Tool Triggers</span>
                  <div className="grid grid-cols-2 gap-2">
                    {activeCall.aiSuggestions.recommendedActions.map((act: any) => (
                      <button
                        key={act.id}
                        onClick={() => handleSendAgentSpeech(`[TOOL EXECUTED: ${act.label}]`)}
                        className="p-2.5 bg-slate-50 border border-slate-200 hover:border-slate-400 rounded-xl text-left transition-all shadow-2xs"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 text-[11px] mb-0.5">
                          <Zap className="w-3 h-3 text-slate-700 shrink-0" />
                          <span className="truncate">{act.label}</span>
                        </div>
                        <span className="text-[9px] text-slate-400 font-mono block truncate">{act.toolName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                Start a call session to generate real-time grounded suggestions.
              </div>
            )}
          </div>

          {/* TwiML Response XML Inspector */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-xs text-slate-900 flex items-center gap-2">
                <Code className="w-4 h-4 text-slate-700" />
                Live TwiML XML Response Code
              </h3>
              <button
                onClick={() => handleCopy(inspectTwiml, 'xml')}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] flex items-center gap-1 font-medium"
              >
                {copiedUrl === 'xml' ? <Check className="w-3 h-3 text-slate-800" /> : <Copy className="w-3 h-3" />}
                {copiedUrl === 'xml' ? 'Copied XML' : 'Copy XML'}
              </button>
            </div>

            <pre className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[11px] font-mono text-slate-800 overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-48">
              {inspectTwiml}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
