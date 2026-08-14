import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneOff,
  Mic,
  Pause,
  Play,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
  Wrench,
  AlertCircle,
  X,
  FileCheck2,
  CreditCard,
  Calendar,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  PatientProfile,
  TranscriptMessage,
  AISuggestion,
  ToolExecution,
  PostCallSummary,
  MedicalHistoryEntry,
  Intent,
} from '../types';
import { joinCall, isVoiceSupported, VoiceCall, VoiceState } from '../lib/voiceClient';

// Every real call starts with an unidentified caller -- identification now happens
// via a real DB lookup (identify_customer / create_customer tools), so this is a
// blank placeholder until the agent runs that lookup, not a stand-in persona.
const UNIDENTIFIED_PATIENT: PatientProfile = {
  id: '',
  clientId: '—',
  name: 'Unidentified Caller',
  age: null,
  gender: '',
  location: '',
  phone: '—',
  email: '',
  policyTier: '—',
  sumInsured: 0,
  preferredNetwork: '—',
  lastClaimDate: '—',
  isAuthenticated: false,
  recentAppointments: [],
  recentInteractions: [],
};

const VOICE_STATUS_LABEL: Record<VoiceState, string> = {
  idle: 'Disconnected',
  connecting: 'Connecting…',
  waiting: 'Waiting for customer…',
  listening: 'Listening',
  transcribing: 'Transcribing…',
  retrieving: 'Retrieving…',
  thinking: 'Generating suggestion…',
};

const EMPTY_SUGGESTION: AISuggestion = {
  intent: 'Waiting for the customer to speak…',
  confidence: 0,
  needsAuth: false,
  suggestedReplies: [],
  suggestedQuestions: [],
  recommendedActions: [],
  groundedSources: [],
  nextProbableQuestion: '',
};

// Lightweight, regex-only extraction of a caller-stated name from a single
// transcript utterance -- deliberately narrow (only "my name is X" / "this is
// X speaking" patterns) rather than a generic "I am X" match, since STT text
// like "I'm looking to book an appointment" would otherwise be misread as a name.
const NON_NAME_WORDS = /\b(calling|looking|trying|wondering|here|would|like|need|want|just|going|hoping)\b/i;

const extractStatedName = (text: string): string | null => {
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const patterns = [
    /\bmy name is\s+([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3})/i,
    /\bthis is\s+([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3})\s+speaking/i,
  ];
  for (const sentence of sentences) {
    for (const pattern of patterns) {
      const match = sentence.match(pattern);
      const captured = match?.[1];
      if (captured) {
        const name = captured.trim().replace(/\s+/g, ' ');
        if (name.length >= 2 && name.length <= 60 && !NON_NAME_WORDS.test(name)) {
          return name;
        }
      }
    }
  }
  return null;
};

interface LiveCallScreenProps {
  callId: string;
  onEndCall: (summary: PostCallSummary | null) => void;
}

export const LiveCallScreen: React.FC<LiveCallScreenProps> = ({ callId, onEndCall }) => {
  // Call State
  const [callDuration, setCallDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isOnHold, setIsOnHold] = useState<boolean>(false);
  const [patient, setPatient] = useState<PatientProfile>(UNIDENTIFIED_PATIENT);
  const [authStatus, setAuthStatus] = useState<'unverified' | 'otp-sent' | 'verified'>('unverified');
  const [medicalHistory, setMedicalHistory] = useState<MedicalHistoryEntry[]>([]);

  // Identify Customer form state
  const [identifyName, setIdentifyName] = useState('');
  const [identifyPhone, setIdentifyPhone] = useState('');
  const [identifyCandidates, setIdentifyCandidates] = useState<any[] | null>(null);
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [identifyError, setIdentifyError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', phone: '', email: '', location: '' });
  const attemptedNamesRef = useRef<Set<string>>(new Set());

  // Intent detection + appointment booking state
  const [detectedIntent, setDetectedIntent] = useState<Intent | null>(null);
  const [isDetectingIntent, setIsDetectingIntent] = useState(false);
  const [bookingForm, setBookingForm] = useState({ specialty: '', preferredDate: '', preferredTime: '', notes: '' });
  const [isBooking, setIsBooking] = useState(false);
  const [bookingResult, setBookingResult] = useState<any | null>(null);

  // Transcript -- built entirely from real STT on both real parties' speech.
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // AI Suggestions State -- pushed by the server after each customer utterance.
  const [suggestion, setSuggestion] = useState<AISuggestion>(EMPTY_SUGGESTION);

  // Tool Executions Log
  const [toolLogs, setToolLogs] = useState<ToolExecution[]>([]);
  const [activeTabRight, setActiveTabRight] = useState<'copilot' | 'tools'>('copilot');

  // End Call Modal
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false);
  const [postCallSummary, setPostCallSummary] = useState<PostCallSummary | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState<boolean>(false);

  const transcriptEndRef = useRef<HTMLDivElement>(null);

  // --- Real-time call: joins as the agent the instant this screen mounts
  // (mounting only happens after the agent has already clicked Accept). ---
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const callRef = useRef<VoiceCall | null>(null);

  // Always points at the latest render's handleEndCallClick (defined further down,
  // closing over the freshest transcript/toolLogs state) so the mount-only join
  // effect below can trigger it without capturing a stale closure.
  const handleEndCallClickRef = useRef<() => void>(() => {});

  const nowTime = () =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  useEffect(() => {
    if (!isVoiceSupported()) {
      setVoiceError('Microphone capture needs Chrome or Edge over HTTPS (or localhost).');
      return;
    }

    joinCall('agent', callId, {
      onState: setVoiceState,
      onTranscript: (sender, text) => {
        setTranscript((prev) => [
          ...prev,
          { id: `t-${Date.now()}-${Math.random()}`, sender, text, timestamp: nowTime() },
        ]);
      },
      onSuggestion: (s) => setSuggestion(s),
      // Covers both a clean hangup (customer clicked End Call, we get 'ended') and
      // an unclean one (tab closed / network dropped, we get 'peer_disconnected')
      // -- either way the call is over, so close out the same way the End Call
      // button would rather than leaving this screen "live" forever.
      onPeerDisconnected: () => {
        setVoiceError('The customer disconnected.');
        handleEndCallClickRef.current();
      },
      onEnded: () => handleEndCallClickRef.current(),
      onError: (message) => setVoiceError(message),
    })
      .then((call) => {
        callRef.current = call;
      })
      .catch((err: any) => {
        setVoiceError(
          err?.name === 'NotAllowedError'
            ? 'Microphone permission was denied. Allow it in the browser and try again.'
            : err?.message || 'Could not join the call.',
        );
      });

    return () => {
      callRef.current?.stop();
      callRef.current = null;
    };
  }, [callId]);

  // Timer effect
  useEffect(() => {
    const timer = setInterval(() => setCallDuration((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // Auto scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // Auto-identify: once the caller states their name out loud, look it up
  // immediately instead of making the agent retype it into the form below.
  // Disambiguation (phone) and new-customer creation still require an explicit
  // agent click -- this only removes the redundant re-entry of a name already spoken.
  useEffect(() => {
    if (authStatus === 'verified' || isIdentifying) return;
    for (const msg of transcript) {
      if (msg.sender !== 'customer') continue;
      const name = extractStatedName(msg.text);
      if (!name) continue;
      const key = name.toLowerCase();
      if (attemptedNamesRef.current.has(key)) continue;
      attemptedNamesRef.current.add(key);
      setIdentifyName(name);
      handleIdentifyCustomer(name);
      break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcript, authStatus, isIdentifying]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Applies a real customer record (from identify_customer / create_customer) to
  // the live call state -- this is the seam that used to just flip isAuthenticated
  // on a blank placeholder.
  const applyIdentifiedCustomer = (customer: any, history: MedicalHistoryEntry[]) => {
    setPatient({
      id: String(customer.id),
      clientId: customer.clientId,
      name: customer.name,
      age: customer.age,
      gender: customer.gender || '',
      location: customer.location || '',
      phone: customer.phone || '',
      email: customer.email || '',
      policyTier: customer.policyTier || '',
      sumInsured: customer.sumInsured || 0,
      preferredNetwork: customer.preferredNetwork || '',
      lastClaimDate: customer.lastClaimDate || '',
      isAuthenticated: true,
      recentAppointments: [],
      recentInteractions: [],
    });
    setMedicalHistory(history);
    setAuthStatus('verified');
    setIdentifyCandidates(null);
    setIdentifyError(null);
    setShowCreateForm(false);
    const defaultSpecialty = history.find((h) => h.specialty)?.specialty;
    if (defaultSpecialty) {
      setBookingForm((prev) => ({ ...prev, specialty: defaultSpecialty }));
    }
  };

  // Execute Tool (generic path, used by AI-recommended actions)
  const handleRunTool = async (action: any) => {
    try {
      const res = await fetch('/api/copilot/execute-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolName: action.toolName, payload: action.payload, callId }),
      });
      const execResult: ToolExecution = await res.json();

      setToolLogs((prev) => [execResult, ...prev]);

      if ((action.toolName === 'identify_customer' || action.toolName === 'create_customer') && execResult.output?.found) {
        applyIdentifiedCustomer(execResult.output.customer, execResult.output.medicalHistory || []);
      }

      const aiNote: TranscriptMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai-note',
        text: `[TOOL EXECUTED: ${action.toolName}] - Result: ${JSON.stringify(execResult.output)}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setTranscript((prev) => [...prev, aiNote]);
    } catch (err) {
      console.error('Tool execution error:', err);
    }
  };

  const handleIdentifyCustomer = async (overrideName?: string, overridePhone?: string) => {
    const name = (overrideName ?? identifyName).trim();
    const phone = (overridePhone ?? identifyPhone).trim();
    if (!name) return;
    setIsIdentifying(true);
    setIdentifyError(null);
    try {
      const res = await fetch('/api/copilot/execute-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'identify_customer',
          payload: { name, phone: phone || undefined },
          callId,
        }),
      });
      const execResult: ToolExecution = await res.json();
      setToolLogs((prev) => [execResult, ...prev]);
      const output: any = execResult.output;
      if (output.found) {
        applyIdentifiedCustomer(output.customer, output.medicalHistory || []);
      } else if (output.needsDisambiguation) {
        setIdentifyCandidates(output.candidates);
      } else {
        setIdentifyCandidates([]);
        setShowCreateForm(true);
        setCreateForm((prev) => ({ ...prev, name, phone }));
      }
    } catch (err) {
      console.error('Identify customer failed:', err);
      setIdentifyError('Could not reach the customer database.');
    } finally {
      setIsIdentifying(false);
    }
  };

  const handleCreateCustomer = async () => {
    if (!createForm.name.trim() || !createForm.phone.trim()) return;
    setIsIdentifying(true);
    setIdentifyError(null);
    try {
      const res = await fetch('/api/copilot/execute-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolName: 'create_customer', payload: createForm, callId }),
      });
      const execResult: ToolExecution = await res.json();
      setToolLogs((prev) => [execResult, ...prev]);
      const output: any = execResult.output;
      if (output.found) {
        applyIdentifiedCustomer(output.customer, []);
      } else {
        setIdentifyError(output.error || 'Could not create the new customer record.');
      }
    } catch (err) {
      console.error('Create customer failed:', err);
      setIdentifyError('Could not reach the customer database.');
    } finally {
      setIsIdentifying(false);
    }
  };

  const handleDetectIntent = async () => {
    setIsDetectingIntent(true);
    try {
      const res = await fetch('/api/copilot/detect-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, callId }),
      });
      const data = await res.json();
      setDetectedIntent(data.intent);
    } catch (err) {
      console.error('Detect intent failed:', err);
    } finally {
      setIsDetectingIntent(false);
    }
  };

  const handleBookAppointment = async () => {
    if (!patient.id || !bookingForm.preferredDate || !bookingForm.preferredTime) return;
    setIsBooking(true);
    try {
      const res = await fetch('/api/copilot/execute-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'book_appointment',
          payload: {
            customerId: patient.id,
            specialty: bookingForm.specialty || undefined,
            preferredDate: bookingForm.preferredDate,
            preferredTime: bookingForm.preferredTime,
            notes: bookingForm.notes || undefined,
          },
          callId,
        }),
      });
      const execResult: ToolExecution = await res.json();
      setToolLogs((prev) => [execResult, ...prev]);
      const output: any = execResult.output;
      setBookingResult(output);
      if (output.matched) {
        setPatient((prev) => ({
          ...prev,
          recentAppointments: [output.appointment, ...prev.recentAppointments],
        }));
      }
    } catch (err) {
      console.error('Book appointment failed:', err);
    } finally {
      setIsBooking(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // End Call & Generate Post Call Report -- reachable either from the button below
  // or automatically via onEnded above if the customer hangs up first.
  const handleEndCallClick = async () => {
    if (showSummaryModal) return; // already ending/ended, don't double-fire
    callRef.current?.stop();
    setIsGeneratingSummary(true);
    setShowSummaryModal(true);

    try {
      await fetch('/api/call/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callId }),
      });

      const res = await fetch('/api/copilot/post-call-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, patient, toolExecutions: toolLogs, notes: [] }),
      });
      const summaryData: PostCallSummary = await res.json();
      setPostCallSummary(summaryData);
    } catch (err) {
      console.error('Error ending call:', err);
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  useEffect(() => {
    handleEndCallClickRef.current = handleEndCallClick;
  });

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-[#F8F9FA] text-slate-800 overflow-hidden font-sans">
      {/* 3-COLUMN MAIN BENTO LAYOUT */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-0 overflow-hidden divide-x divide-slate-200/80">
        {/* LEFT COLUMN: PATIENT PROFILE & AUTH STATUS (3 COLS) */}
        <div className="lg:col-span-3 bg-white p-4 flex flex-col space-y-4 overflow-y-auto text-xs">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3 relative overflow-hidden shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Caller Identity</span>
              {authStatus === 'verified' ? (
                <span className="flex items-center gap-1 bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded-full font-bold text-[10px]">
                  <Unlock className="w-3 h-3" /> IDENTIFIED
                </span>
              ) : (
                <span className="flex items-center gap-1 bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-bold text-[10px]">
                  <Lock className="w-3 h-3" /> UNIDENTIFIED
                </span>
              )}
            </div>

            {authStatus === 'verified' ? (
              <>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-white font-extrabold text-base">
                    {patient.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{patient.name}</h3>
                    <div className="text-[11px] text-slate-500 font-mono">{patient.clientId}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">Location:</span>
                    <span className="font-semibold text-slate-700">{patient.location || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Phone Number:</span>
                    <span className="font-semibold text-slate-700">{patient.phone || '—'}</span>
                  </div>
                </div>
              </>
            ) : !showCreateForm ? (
              <div className="space-y-2">
                <input
                  value={identifyName}
                  onChange={(e) => setIdentifyName(e.target.value)}
                  placeholder="Caller's full name"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                <input
                  value={identifyPhone}
                  onChange={(e) => setIdentifyPhone(e.target.value)}
                  placeholder="Phone (if multiple matches)"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                <button
                  onClick={() => handleIdentifyCustomer()}
                  disabled={isIdentifying || !identifyName.trim()}
                  className="w-full py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isIdentifying ? 'Looking up…' : 'Identify Customer'}
                </button>
                {identifyError && <div className="text-rose-600 text-[11px]">{identifyError}</div>}
                {identifyCandidates && identifyCandidates.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Multiple matches — confirm phone</div>
                    {identifyCandidates.map((c) => (
                      <div key={c.id} className="p-2 bg-white border border-slate-200 rounded-lg text-[11px] flex items-center justify-between">
                        <span>{c.name}</span>
                        <span className="font-mono text-slate-400">{c.phone}</span>
                      </div>
                    ))}
                  </div>
                )}
                {identifyCandidates !== null && identifyCandidates.length === 0 && (
                  <div className="text-[11px] text-slate-500">No existing record found for this name.</div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[10px] font-bold text-slate-500 uppercase">New Customer</div>
                <input
                  value={createForm.name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Full name"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                <input
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="Phone"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                <input
                  value={createForm.email}
                  onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="Email (optional)"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                <input
                  value={createForm.location}
                  onChange={(e) => setCreateForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Location (optional)"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
                {identifyError && <div className="text-rose-600 text-[11px]">{identifyError}</div>}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setShowCreateForm(false)}
                    className="flex-1 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleCreateCustomer}
                    disabled={isIdentifying || !createForm.name.trim() || !createForm.phone.trim()}
                    className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs"
                  >
                    {isIdentifying ? 'Creating…' : 'Create Record'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2 shadow-2xs">
            <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-slate-700" />
              Policy & Billing
            </h4>
            <div className="space-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Policy Tier:</span>
                <span className="font-semibold text-slate-800">{patient.policyTier || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sum Insured:</span>
                <span className="font-mono text-slate-900 font-bold">
                  {patient.sumInsured ? `AED ${patient.sumInsured.toLocaleString()}` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Preferred Network:</span>
                <span className="text-slate-700 truncate max-w-[140px]">{patient.preferredNetwork || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Claim:</span>
                <span className="font-mono text-slate-900">{patient.lastClaimDate || '—'}</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2 shadow-2xs">
            <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-slate-700" />
              Medical History
            </h4>
            {medicalHistory.length === 0 ? (
              <div className="text-slate-400 text-center py-3 text-[11px]">No history on file yet.</div>
            ) : (
              <div className="space-y-1.5">
                {medicalHistory.map((h) => (
                  <div key={h.id} className="p-2 bg-white border border-slate-200 rounded-lg text-[11px] space-y-0.5">
                    <div className="font-semibold text-slate-800">{h.condition || 'Condition unspecified'}</div>
                    <div className="text-slate-500">{h.specialty} • as of {h.recordedDate}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2.5 flex-1 shadow-2xs">
            <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-700" />
              Upcoming & Recent Appointments
            </h4>
            <div className="space-y-2">
              {patient.recentAppointments.length === 0 && (
                <div className="text-slate-400 text-center py-4 text-[11px]">No appointments on file yet.</div>
              )}
              {patient.recentAppointments.map((apt) => (
                <div key={apt.id} className="p-2.5 bg-white border border-slate-200/80 rounded-xl space-y-1">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span>{apt.specialty}</span>
                    <span className="text-[10px] bg-slate-100 text-slate-800 border border-slate-200 px-1.5 py-0.2 rounded font-bold">
                      {apt.status}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">{apt.hospitalName || 'Hospital pending confirmation'}</div>
                  <div className="text-[10px] text-slate-400 font-mono">{apt.preferredDate} at {apt.preferredTime}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* MIDDLE COLUMN: LIVE TRANSCRIPT (5 COLS) */}
        <div className="lg:col-span-5 bg-[#F8F9FA] flex flex-col h-full overflow-hidden">
          <div className="p-3 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-slate-800 animate-ping" />
              <span className="font-bold text-slate-800">Live Call Speech Transcript</span>

              <span
                className={`ml-1 px-2 py-0.5 rounded-full border font-bold text-[10px] uppercase tracking-wider ${
                  voiceState === 'listening'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : voiceState === 'idle'
                      ? 'bg-slate-100 text-slate-500 border-slate-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {VOICE_STATUS_LABEL[voiceState]}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-slate-400">
              <Mic className="w-3.5 h-3.5" />
              <span className="text-[10px] font-semibold">Your mic is live — just speak</span>
            </div>
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-3 font-sans">
            {transcript.length === 0 && (
              <div className="text-center text-slate-400 text-xs py-10">
                Waiting for the customer to speak…
              </div>
            )}
            {transcript.map((msg) => {
              const isCust = msg.sender === 'customer';
              const isExec = msg.sender === 'executive';

              if (msg.sender === 'ai-note') {
                return (
                  <div key={msg.id} className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 font-mono">
                    {msg.text}
                  </div>
                );
              }

              return (
                <div key={msg.id} className={`flex flex-col ${isExec ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] text-slate-400">
                    <span className="font-bold uppercase tracking-wider">
                      {isCust ? 'Customer' : 'Executive (You)'}
                    </span>
                    <span>• {msg.timestamp}</span>
                  </div>

                  <div
                    className={`max-w-[85%] p-3 rounded-2xl text-xs leading-relaxed shadow-2xs ${
                      isExec
                        ? 'bg-slate-900 border border-slate-800 text-white rounded-tr-none font-medium'
                        : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
            <div ref={transcriptEndRef} />
          </div>

          {voiceError && (
            <div className="p-3 bg-white border-t border-slate-200">
              <div className="flex items-start gap-1.5 p-2 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>{voiceError}</span>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: REAL-TIME AI COPILOT ENGINE (4 COLS) */}
        <div className="lg:col-span-4 bg-white flex flex-col h-full overflow-hidden border-l border-slate-200">
          <div className="p-3 bg-white border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-slate-700 animate-pulse" />
              <span className="font-bold text-xs text-slate-900">AI Copilot Recommendations</span>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-[10px]">
              <button
                onClick={() => setActiveTabRight('copilot')}
                className={`px-2 py-1 rounded-lg font-bold transition-all ${
                  activeTabRight === 'copilot' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-500'
                }`}
              >
                Copilot
              </button>
              <button
                onClick={() => setActiveTabRight('tools')}
                className={`px-2 py-1 rounded-lg font-bold transition-all ${
                  activeTabRight === 'tools' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-500'
                }`}
              >
                Tool Logs ({toolLogs.length})
              </button>
            </div>
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-4 text-xs">
            {activeTabRight === 'copilot' && (
              <>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-2xs">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Detected Intent</span>
                    <span className="font-bold text-slate-900 text-xs truncate max-w-[200px] block">
                      {suggestion.intent}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">AI Confidence</span>
                    <span className="font-mono font-extrabold text-slate-900 text-sm">
                      {suggestion.confidence}%
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Customer Intent</span>
                    {detectedIntent && (
                      <span className="text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded-full">
                        {detectedIntent.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={handleDetectIntent}
                    disabled={isDetectingIntent || transcript.length === 0}
                    className="w-full py-2 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-800 font-bold rounded-xl text-xs"
                  >
                    {isDetectingIntent ? 'Detecting…' : 'Detect Intent'}
                  </button>

                  {detectedIntent === 'appointment_booking' && authStatus === 'verified' && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <div className="text-[10px] font-bold text-slate-500 uppercase">Book Appointment</div>
                      <input
                        value={bookingForm.specialty}
                        onChange={(e) => setBookingForm((p) => ({ ...p, specialty: e.target.value }))}
                        placeholder="Specialty"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          value={bookingForm.preferredDate}
                          onChange={(e) => setBookingForm((p) => ({ ...p, preferredDate: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                        <input
                          type="time"
                          value={bookingForm.preferredTime}
                          onChange={(e) => setBookingForm((p) => ({ ...p, preferredTime: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                      <input
                        value={bookingForm.notes}
                        onChange={(e) => setBookingForm((p) => ({ ...p, notes: e.target.value }))}
                        placeholder="Notes (optional)"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                      <button
                        onClick={handleBookAppointment}
                        disabled={isBooking || !bookingForm.preferredDate || !bookingForm.preferredTime}
                        className="w-full py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs"
                      >
                        {isBooking ? 'Booking…' : 'Book Appointment'}
                      </button>
                      {bookingResult && (
                        bookingResult.matched ? (
                          <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                            Booked at {bookingResult.hospital?.name} ({bookingResult.hospital?.networkStatus}, {bookingResult.hospital?.rating}★)
                          </div>
                        ) : (
                          <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                            {bookingResult.reason}
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {detectedIntent === 'billing_insurance_inquiry' && (
                    <div className="text-[11px] text-slate-600 pt-2 border-t border-slate-200">
                      Use the Policy & Billing panel on the left to answer coverage questions.
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="font-bold text-slate-700 flex items-center justify-between text-[11px]">
                    <span className="uppercase text-[10px] tracking-wider text-slate-400">Suggested Executive Replies</span>
                    <span className="text-slate-400 text-[10px]">Read aloud — your mic picks it up</span>
                  </div>

                  {suggestion.suggestedReplies.length === 0 ? (
                    <div className="text-slate-400 text-center py-6 text-xs">No suggestions yet.</div>
                  ) : (
                    suggestion.suggestedReplies.map((reply) => (
                      <div
                        key={reply.id}
                        className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2 hover:border-slate-400 transition-all group shadow-2xs"
                      >
                        <p className="text-slate-800 text-xs leading-relaxed italic">"{reply.text}"</p>
                        <div className="text-[10px] text-slate-600 bg-white p-2 rounded-xl border border-slate-200">
                          💡 <strong className="text-slate-800">Why:</strong> {reply.reason}
                        </div>
                        <div className="flex items-center justify-end pt-1">
                          <button
                            onClick={() => handleCopy(reply.text, reply.id)}
                            className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 rounded-xl border border-slate-200 transition-colors"
                            title="Copy text"
                          >
                            {copiedId === reply.id ? <Check className="w-3.5 h-3.5 text-slate-900" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <span className="font-bold text-slate-400 text-[10px] uppercase tracking-wider block">Recommended Actions</span>
                  <div className="grid grid-cols-1 gap-2">
                    {suggestion.recommendedActions.map((action) => (
                      <button
                        key={action.id}
                        onClick={() => handleRunTool(action)}
                        className="p-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl text-left flex items-center justify-between transition-colors group"
                      >
                        <div className="flex items-center gap-2">
                          <Wrench className="w-3.5 h-3.5 text-slate-700" />
                          <span className="font-semibold text-slate-800 text-xs">{action.label}</span>
                        </div>
                        <span className="text-[10px] font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200 group-hover:bg-slate-200">
                          Execute
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="font-bold text-slate-400 text-[10px] uppercase tracking-wider block">Grounded Knowledge Sources</span>
                  <div className="space-y-2">
                    {suggestion.groundedSources.map((source) => (
                      <div key={source.id} className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl text-[11px] space-y-1">
                        <div className="flex items-center justify-between font-bold text-slate-800">
                          <span className="truncate max-w-[180px]">{source.title}</span>
                          <span className="text-slate-700 font-mono text-[10px]">{Math.round(source.confidenceScore * 100)}% Match</span>
                        </div>
                        <p className="text-slate-500 leading-snug line-clamp-2">{source.chunkContent}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeTabRight === 'tools' && (
              <div className="space-y-3">
                <span className="font-bold text-slate-700 text-[11px] block">Executed Backend Tools</span>
                {toolLogs.length === 0 ? (
                  <div className="text-slate-400 text-center py-8 text-xs">No tool calls executed yet during this call.</div>
                ) : (
                  toolLogs.map((log) => (
                    <div key={log.id} className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{log.toolName}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{log.latencyMs}ms</span>
                      </div>
                      <div className="bg-white p-2 rounded-xl font-mono text-[10px] text-slate-700 border border-slate-200 overflow-x-auto">
                        {JSON.stringify(log.output, null, 2)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM CALL CONTROLS BAR */}
      <div className="bg-white border-t border-slate-200 p-3.5 flex items-center justify-between text-xs px-6 shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-mono font-bold text-slate-900 text-sm">{formatTime(callDuration)}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1 h-4">
            {[40, 80, 20, 90, 60, 30, 75, 45, 85].map((h, i) => (
              <div
                key={i}
                className="w-1 bg-slate-800 rounded-full animate-pulse"
                style={{ height: `${h}%`, animationDelay: `${i * 100}ms` }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              const next = !isMuted;
              setIsMuted(next);
              callRef.current?.setMuted(next);
            }}
            className={`p-2.5 rounded-xl border font-semibold flex items-center gap-1.5 transition-colors ${
              isMuted ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span className="hidden md:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            onClick={() => setIsOnHold(!isOnHold)}
            className={`p-2.5 rounded-xl border font-semibold flex items-center gap-1.5 transition-colors ${
              isOnHold ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            {isOnHold ? <Play className="w-4 h-4 text-amber-600" /> : <Pause className="w-4 h-4" />}
            <span className="hidden md:inline">{isOnHold ? 'Resume Call' : 'Hold Call'}</span>
          </button>

          <button
            onClick={handleEndCallClick}
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs flex items-center gap-2 transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Call & Generate CRM Summary</span>
          </button>
        </div>
      </div>

      {/* POST-CALL CRM SUMMARY MODAL */}
      {showSummaryModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full p-6 space-y-5 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-slate-800" />
                <h3 className="font-bold text-lg text-slate-900">Post-Call AI CRM Summary</h3>
              </div>
              <button
                onClick={() => {
                  // The call already ended server-side the moment "End Call" was
                  // clicked -- closing this modal via X must still leave the call,
                  // not leave the agent looking at a screen for a call that's over.
                  setShowSummaryModal(false);
                  onEndCall(postCallSummary);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isGeneratingSummary || !postCallSummary ? (
              <div className="py-12 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-slate-800 animate-spin mx-auto" />
                <div className="font-bold text-slate-800 text-sm">Generating Structured CRM Post-Call Report...</div>
                <div className="text-xs text-slate-500">Categorizing resolution status, action items, and sentiment analytics</div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <div>
                    <span className="text-slate-400 block">Patient Name</span>
                    <span className="font-bold text-slate-800">{postCallSummary.patientName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Call Duration</span>
                    <span className="font-bold text-slate-800">{postCallSummary.duration}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Resolution</span>
                    <span className="font-bold text-slate-900">{postCallSummary.resolutionStatus}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Sentiment Score</span>
                    <span className="font-bold text-slate-900">{postCallSummary.sentimentScore}%</span>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1">
                  <span className="text-slate-600 font-bold">Issue Summary:</span>
                  <p className="text-slate-700 leading-relaxed">{postCallSummary.issueSummary}</p>
                </div>

                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1">
                  <span className="text-slate-600 font-bold">Action Items Completed:</span>
                  <ul className="list-disc list-inside text-slate-700 space-y-1">
                    {postCallSummary.actionItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={() => {
                      setShowSummaryModal(false);
                      onEndCall(postCallSummary);
                    }}
                    className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow-xs"
                  >
                    Save to EHR & Close Call
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
