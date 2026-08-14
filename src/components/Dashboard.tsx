import React from 'react';
import {
  Phone,
  Clock,
  CheckCircle2,
  Database,
  FileText,
  Zap,
  ArrowUpRight,
  ShieldCheck,
  Radio,
} from 'lucide-react';
import { mockDocuments } from '../data/mockData';

interface DashboardProps {
  onNavigate: (tab: any) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  onNavigate,
}) => {
  const kpiCards = [
    { title: 'Total Calls Today', value: '1,428', change: '+12.4%', icon: Phone },
    { title: 'Live Active Calls', value: '18', change: 'Live Now', icon: Zap },
    { title: 'Avg Resolution Time', value: '3m 18s', change: '-42s faster', icon: Clock },
    { title: 'AI Copilot Accuracy', value: '98.4%', change: '+1.2%', icon: CheckCircle2 },
  ];

  const recentCalls = [
    { id: 'CALL-1082', caller: 'Eleanor Vance', intent: 'Appointment Reschedule & Insurance', duration: '4m 12s', sentiment: 'Positive', score: '98%', status: 'Completed' },
    { id: 'CALL-1081', caller: 'Robert Hayes', intent: 'Lab Report Results Inquiry', duration: '2m 45s', sentiment: 'Neutral', score: '96%', status: 'Completed' },
    { id: 'CALL-1080', caller: 'Sophia Martinez', intent: 'Prescription Refill & Route', duration: '3m 10s', sentiment: 'Positive', score: '99%', status: 'Completed' },
    { id: 'CALL-1079', caller: 'David Chen', intent: 'Billing Clarification & Copay', duration: '5m 02s', sentiment: 'Neutral', score: '94%', status: 'Completed' },
  ];

  return (
    <div className="p-6 lg:p-10 space-y-8 bg-[#F8F9FA] min-h-screen text-slate-800 font-sans">
      {/* PureHealth Hero Banner */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-8 shadow-xs relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              Science of Longevity
            </span>
            <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-400">
              Care & Cover Platform
            </span>
          </div>

          <h2 className="text-3xl font-light text-slate-900 tracking-tight">
            PureHealth <span className="font-semibold text-slate-900">Voice Intelligence</span>
          </h2>

          <p className="text-sm text-slate-500 leading-relaxed font-normal">
            Empowering PureHealth customer care executives with real-time AI voice copilot assistance, grounded knowledge retrieval, and automated Twilio telephony workflows.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
          <button
            onClick={() => onNavigate('twilio-center')}
            className="w-full sm:w-auto px-5 py-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-2xl transition-all flex items-center justify-center gap-2"
          >
            <Radio className="w-4 h-4 text-slate-700" />
            <span>Twilio Phone Setup</span>
          </button>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs hover:border-slate-300 transition-all space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{card.title}</span>
                <div className="p-2 rounded-xl bg-slate-50 text-slate-700">
                  <Icon className="w-4 h-4 text-slate-700" />
                </div>
              </div>
              <div className="text-2xl font-light text-slate-900 tracking-tight">{card.value}</div>
              <div className="text-[11px] text-slate-600 font-medium pt-1">
                {card.change}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Call Records (8 cols) */}
        <div className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-semibold text-sm text-slate-900">Recent Customer Call Sessions</h3>
              <p className="text-xs text-slate-400">PureHealth patient care interaction log</p>
            </div>
            <button
              onClick={() => onNavigate('call-history')}
              className="text-xs text-slate-900 hover:text-slate-600 font-medium flex items-center gap-1"
            >
              View Full Log <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-100">
                <tr>
                  <th className="p-3">Patient Name & ID</th>
                  <th className="p-3">Inquiry Topic</th>
                  <th className="p-3">Duration</th>
                  <th className="p-3">CSAT Score</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {recentCalls.map((call) => (
                  <tr key={call.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3 font-medium">
                      <div className="text-slate-900 font-semibold text-xs">{call.caller}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{call.id}</div>
                    </td>
                    <td className="p-3 text-slate-600">{call.intent}</td>
                    <td className="p-3 text-slate-500 font-mono">{call.duration}</td>
                    <td className="p-3">
                      <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-semibold">
                        {call.score}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => onNavigate('call-history')}
                        className="text-slate-900 hover:text-slate-600 font-medium text-xs underline"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Knowledge & System Status (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Active Knowledge Resources */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-700" />
                PureHealth SOP Policies
              </h3>
              <button
                onClick={() => onNavigate('knowledge-base')}
                className="text-xs text-slate-900 hover:underline font-medium"
              >
                Manage
              </button>
            </div>

            <div className="space-y-2.5">
              {mockDocuments.slice(0, 3).map((doc) => (
                <div key={doc.id} className="p-3 bg-slate-50 border border-slate-200/60 rounded-xl flex items-center justify-between text-xs">
                  <div className="truncate pr-2">
                    <div className="font-medium text-slate-800 truncate">{doc.fileName}</div>
                    <div className="text-[10px] text-slate-400">{doc.category}</div>
                  </div>
                  <span className="bg-white text-slate-700 border border-slate-200 font-medium text-[10px] px-2 py-0.5 rounded shrink-0">
                    {doc.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* System Security */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-xs">
              <ShieldCheck className="w-4.5 h-4.5 text-slate-800" />
              PureHealth Enterprise Security
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              All call transcripts and patient records are encrypted at rest and in transit in compliance with UAE Healthcare & HIPAA data protection standard.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

