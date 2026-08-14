import React, { useState } from 'react';
import { History, Search, FileText, CheckCircle2 } from 'lucide-react';
import { mockPostCallSummary } from '../data/mockData';

export const CallHistory: React.FC = () => {
  const [selectedCall, setSelectedCall] = useState<any>(mockPostCallSummary);

  const historyList = [
    { callId: 'CALL-2026-0891', patientName: 'Eleanor Vance', date: 'Today, 10:02 AM', intent: 'Appointment Reschedule & Insurance', duration: '4m 12s', status: 'Resolved' },
    { callId: 'CALL-2026-0890', patientName: 'Robert Hayes', date: 'Today, 09:30 AM', intent: 'Lab Report Results Inquiry', duration: '2m 45s', status: 'Resolved' },
    { callId: 'CALL-2026-0889', patientName: 'Sophia Martinez', date: 'Yesterday, 04:15 PM', intent: 'Prescription Refill', duration: '3m 10s', status: 'Resolved' },
    { callId: 'CALL-2026-0888', patientName: 'David Chen', date: 'Yesterday, 02:00 PM', intent: 'Billing Inquiry', duration: '5m 02s', status: 'Resolved' },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 bg-[#F8F9FA] text-slate-800 min-h-screen font-sans">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
            Post-Call Audits
          </span>
        </div>
        <h2 className="text-2xl font-light text-slate-900 tracking-tight flex items-center gap-2">
          <History className="w-6 h-6 text-slate-800" />
          Customer Call History & Post-Call AI Summaries
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Review historical transcripts, tools invoked, grounded SOP quotes, and CRM action item logs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List (5 Cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-4 space-y-3 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Past Calls</span>
          <div className="space-y-2">
            {historyList.map((c) => (
              <div
                key={c.callId}
                onClick={() => setSelectedCall(mockPostCallSummary)}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                  selectedCall?.callId === c.callId
                    ? 'bg-slate-100 border-slate-900 shadow-2xs font-semibold'
                    : 'bg-slate-50 border-slate-200/80 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-xs text-slate-900 mb-1">
                  <span>{c.patientName}</span>
                  <span className="text-[10px] font-mono text-slate-400">{c.duration}</span>
                </div>
                <div className="text-[11px] text-slate-800 font-medium">{c.intent}</div>
                <div className="text-[10px] text-slate-400 mt-1 font-mono">{c.date} • {c.callId}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Report Inspector (7 Cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4 shadow-2xs text-xs">
          {selectedCall ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                <div>
                  <h3 className="font-bold text-base text-slate-900">{selectedCall.patientName}</h3>
                  <span className="text-[10px] text-slate-400 font-mono">Call ID: {selectedCall.callId}</span>
                </div>
                <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2.5 py-1 rounded text-[10px] font-bold">
                  {selectedCall.resolutionStatus}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase tracking-wider">Primary Intent:</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">{selectedCall.primaryIntent}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase tracking-wider">CSAT Estimate:</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">5 / 5 Stars ({selectedCall.sentimentScore}% Positive)</span>
                </div>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                <span className="text-slate-500 font-bold block text-[10px] uppercase tracking-wider">Issue Summary</span>
                <p className="text-slate-700 leading-relaxed text-xs">{selectedCall.issueSummary}</p>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                <span className="text-slate-500 font-bold block text-[10px] uppercase tracking-wider">Action Items Executed</span>
                <ul className="list-disc list-inside text-slate-700 space-y-1 text-xs">
                  {selectedCall.actionItems.map((a: string, i: number) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                <span className="text-slate-500 font-bold block text-[10px] uppercase tracking-wider">Grounded SOPs & Tools Used</span>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedCall.toolsInvoked.map((t: string) => (
                    <span key={t} className="bg-white border border-slate-200 px-2 py-0.5 rounded font-mono text-[10px] text-slate-800 font-bold">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-slate-400 text-center py-16">Select a past call to view post-call CRM details.</div>
          )}
        </div>
      </div>
    </div>
  );
};
