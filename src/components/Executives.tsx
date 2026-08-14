import React from 'react';
import { Users, Phone, CheckCircle2, Bot, Star } from 'lucide-react';

export const Executives: React.FC = () => {
  const executives = [
    { id: 'EXEC-402', name: 'Alex Morgan', role: 'Senior Care Executive', status: 'On Call (Eleanor Vance)', callsToday: 24, csat: '4.95', copilotAcceptance: '98%' },
    { id: 'EXEC-405', name: 'Marcus Miller', role: 'Patient Triage Specialist', status: 'Available', callsToday: 19, csat: '4.88', copilotAcceptance: '96%' },
    { id: 'EXEC-408', name: 'Jessica Taylor', role: 'Insurance & Billing Executive', status: 'On Call', callsToday: 22, csat: '4.92', copilotAcceptance: '99%' },
    { id: 'EXEC-412', name: 'David Kim', role: 'Pharmacy & Clinical Assistant', status: 'Break', callsToday: 15, csat: '4.85', copilotAcceptance: '94%' },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              Staff Performance
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-slate-800" />
            Customer Care Executive Roster
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage support staff, live copilot assistance status, and agent performance analytics.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {executives.map((exec) => (
          <div key={exec.id} className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-2xs hover:border-slate-400 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-300 flex items-center justify-center font-bold text-slate-800 text-xs shrink-0">
                  {exec.name.split(' ').map((n) => n[0]).join('')}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{exec.name}</h3>
                  <p className="text-[10px] text-slate-500">{exec.role} • {exec.id}</p>
                </div>
              </div>

              <span className={`px-2.5 py-1 rounded text-[10px] font-bold ${
                exec.status.includes('On Call') ? 'bg-rose-50 text-rose-700 border border-rose-200 animate-pulse' : 'bg-slate-100 text-slate-800 border border-slate-200'
              }`}>
                {exec.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/60">
                <span className="text-slate-400 text-[10px] block font-medium">Calls Today</span>
                <span className="font-extrabold text-slate-900">{exec.callsToday}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/60">
                <span className="text-slate-400 text-[10px] block font-medium">CSAT Score</span>
                <span className="font-extrabold text-slate-900 flex items-center justify-center gap-1">
                  <Star className="w-3 h-3 fill-slate-800 text-slate-800" /> {exec.csat}
                </span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/60">
                <span className="text-slate-400 text-[10px] block font-medium">AI Copilot Rate</span>
                <span className="font-extrabold text-slate-900">{exec.copilotAcceptance}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

