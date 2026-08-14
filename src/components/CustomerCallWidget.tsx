import React, { useRef, useState } from 'react';
import { Phone, PhoneOff, Mic, MicOff, AlertCircle, Loader2 } from 'lucide-react';
import { joinCall, isVoiceSupported, VoiceCall, VoiceState } from '../lib/voiceClient';

type WidgetStage = 'idle' | 'starting' | 'in-call' | 'ended' | 'rejected';

const STAGE_LABEL: Record<VoiceState, string> = {
  idle: 'Disconnected',
  connecting: 'Connecting…',
  waiting: 'Waiting for an agent to join…',
  listening: 'Connected — speak naturally',
  transcribing: 'Listening…',
  retrieving: 'One moment…',
  thinking: 'One moment…',
};

export const CustomerCallWidget: React.FC = () => {
  const [stage, setStage] = useState<WidgetStage>('idle');
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const callRef = useRef<VoiceCall | null>(null);
  const callIdRef = useRef<string | null>(null);

  const handleStartCall = async () => {
    setError(null);

    if (!isVoiceSupported()) {
      setError('Microphone capture needs Chrome or Edge over HTTPS (or localhost).');
      return;
    }

    setStage('starting');
    try {
      const res = await fetch('/api/call/initiate', { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || 'Could not start the call right now.');
      }
      const { callId } = await res.json();
      callIdRef.current = callId;

      const call = await joinCall('customer', callId, {
        onState: setVoiceState,
        onPeerDisconnected: () => {
          setError('The agent disconnected.');
          setStage('ended');
          callRef.current = null;
        },
        onEnded: () => {
          setStage('ended');
          callRef.current = null;
        },
        onRejected: () => {
          setStage('rejected');
          callRef.current = null;
        },
        onError: (message) => setError(message),
      });

      callRef.current = call;
      setIsMuted(false);
      setStage('in-call');
    } catch (err: any) {
      setError(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow it in the browser and try again.'
          : err?.message || 'Could not start the call.',
      );
      setStage('idle');
    }
  };

  const handleEndCall = async () => {
    callRef.current?.stop();
    callRef.current = null;
    setStage('ended');
    try {
      await fetch('/api/call/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callId: callIdRef.current }),
      });
    } catch {
      // best-effort -- the socket close already tears down the server-side call
    } finally {
      callIdRef.current = null;
    }
  };

  const handleCallAgain = () => {
    setError(null);
    setStage('idle');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col items-center justify-center font-sans p-6">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl shadow-xl p-8 space-y-6 text-center">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">PureHealth Support</h1>
          <p className="text-xs text-slate-500 mt-1">Speak with a live care executive</p>
        </div>

        {stage === 'idle' && (
          <button
            onClick={handleStartCall}
            className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <Phone className="w-4 h-4" />
            Call PureHealth Support
          </button>
        )}

        {stage === 'starting' && (
          <div className="py-6 flex flex-col items-center gap-2 text-slate-600">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-xs font-semibold">{STAGE_LABEL[voiceState] || 'Connecting…'}</span>
          </div>
        )}

        {stage === 'in-call' && (
          <div className="space-y-4">
            <div
              className={`px-3 py-2 rounded-full text-[11px] font-bold uppercase tracking-wider border inline-flex items-center gap-1.5 ${
                voiceState === 'listening' || voiceState === 'transcribing'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <Mic className="w-3 h-3" />
              {STAGE_LABEL[voiceState]}
            </div>

            <p className="text-xs text-slate-400 py-4">You're connected — speak naturally.</p>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const next = !isMuted;
                  setIsMuted(next);
                  callRef.current?.setMuted(next);
                }}
                className={`flex-1 py-3 rounded-2xl font-bold flex items-center justify-center gap-2 border transition-colors ${
                  isMuted
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {isMuted ? 'Unmute' : 'Mute'}
              </button>

              <button
                onClick={handleEndCall}
                className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                End Call
              </button>
            </div>
          </div>
        )}

        {stage === 'ended' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">Your call has ended. Thank you for calling PureHealth.</p>
            <button
              onClick={handleCallAgain}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl transition-colors"
            >
              Call Again
            </button>
          </div>
        )}

        {stage === 'rejected' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">No agent is available to take your call right now. Please try again shortly.</p>
            <button
              onClick={handleCallAgain}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl transition-colors"
            >
              Try Again
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-1.5 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700 text-left">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
};
