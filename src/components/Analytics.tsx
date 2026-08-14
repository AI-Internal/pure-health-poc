import React from 'react';
import { BarChart3, TrendingUp, Clock, CheckCircle2, ShieldAlert, Cpu } from 'lucide-react';

export const Analytics: React.FC = () => {
  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
            Performance Metrics
          </span>
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-slate-800" />
          AI Copilot Executive Analytics & Insights
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Monitor average handle times, copilot acceptance rates, tool execution metrics, model latency, and grounded accuracy.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Avg Handle Time (AHT)</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">3m 18s</div>
          <span className="text-[10px] text-slate-700 font-bold mt-1 block">↓ 24% faster than baseline</span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">AI Suggestion Acceptance</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">98.4%</div>
          <span className="text-[10px] text-slate-700 font-bold mt-1 block">↑ Executives adopt replies</span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Average Latency</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">140 ms</div>
          <span className="text-[10px] text-slate-500 font-mono mt-1 block">Gemini 2.5 Flash Stream</span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Hallucination Rate</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">&lt; 0.1%</div>
          <span className="text-[10px] text-slate-700 font-bold mt-1 block">Strictly grounded in SOPs</span>
        </div>
      </div>

      {/* Visual Chart Bars */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4 shadow-2xs">
          <h3 className="font-bold text-sm text-slate-900">Most Frequently Used Backend Tools</h3>
          <div className="space-y-3.5 text-xs">
            {[
              { name: 'Customer Authentication API', pct: 95 },
              { name: 'Reschedule Appointment Engine', pct: 88 },
              { name: 'Insurance Coverage & Copay Lookup', pct: 82 },
              { name: 'Doctor Calendar Availability', pct: 76 },
              { name: 'FHIR Lab Results Server', pct: 64 },
            ].map((t, i) => (
              <div key={i} className="space-y-1">
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>{t.name}</span>
                  <span className="font-mono text-slate-900 font-bold">{t.pct}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                  <div className="bg-slate-800 h-full rounded-full" style={{ width: `${t.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4 shadow-2xs">
          <h3 className="font-bold text-sm text-slate-900">Top Caller Request Categories</h3>
          <div className="space-y-2.5 text-xs">
            {[
              { name: 'Appointment Booking & Rescheduling', count: '540 calls (38%)' },
              { name: 'Insurance Policy & Copay Verification', count: '410 calls (29%)' },
              { name: 'Lab Report Results & Physician Notes', count: '280 calls (20%)' },
              { name: 'Billing & Claims Clarification', count: '120 calls (8%)' },
              { name: 'Pharmacy & Refill Route', count: '78 calls (5%)' },
            ].map((cat, i) => (
              <div key={i} className="flex items-center justify-between p-3 bg-slate-50/80 rounded-xl border border-slate-200/60">
                <span className="text-slate-800 font-medium">{cat.name}</span>
                <span className="text-slate-800 font-mono font-bold text-[11px] bg-slate-100 px-2 py-0.5 rounded border border-slate-200">{cat.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

