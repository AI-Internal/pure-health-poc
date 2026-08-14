import React from 'react';
import { Database, Plus, RefreshCw } from 'lucide-react';

export const DataSources: React.FC = () => {
  const sources = [
    { name: 'PureHealth FHIR Server v4', type: 'FHIR / HL7 EHR', status: 'Connected', sync: 'Real-time', docs: '142,000 Patient Records' },
    { name: 'Aetna Payer Portal API', type: 'Insurance Gateway', status: 'Connected', sync: '5 mins ago', docs: 'Coverage Matrices' },
    { name: 'PostgreSQL Clinical DB', type: 'Relational Database', status: 'Connected', sync: '1 min ago', docs: 'Doctor Rosters & Schedules' },
    { name: 'SharePoint Care SOPs', type: 'Cloud Storage', status: 'Connected', sync: '1 hour ago', docs: '48 PDF SOP Documents' },
    { name: 'Amazon S3 Medical Archives', type: 'Object Storage', status: 'Connected', sync: 'Daily Sync', docs: 'Lab Result PDFs & Scans' },
    { name: 'Snowflake Analytics Data Lake', type: 'Data Warehouse', status: 'Inactive', sync: 'Manual', docs: 'Historical Call Audits' },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 bg-[#F8F9FA] text-slate-800 min-h-screen font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              API Connectors
            </span>
          </div>
          <h2 className="text-2xl font-light text-slate-900 tracking-tight flex items-center gap-2">
            <Database className="w-6 h-6 text-slate-800" />
            Connected Enterprise Data Sources
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage live API connectors, EHR servers, cloud object storage, and relational databases.
          </p>
        </div>

        <button className="flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-2xs transition-colors shrink-0">
          <Plus className="w-4 h-4" /> Connect New Source
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sources.map((src, i) => (
          <div key={i} className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3 shadow-2xs hover:border-slate-400 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">{src.type}</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                src.status === 'Connected' ? 'bg-slate-100 text-slate-800 border border-slate-200' : 'bg-slate-100 text-slate-500'
              }`}>
                {src.status}
              </span>
            </div>

            <h3 className="font-bold text-sm text-slate-900">{src.name}</h3>

            <div className="text-xs space-y-1.5 text-slate-500 pt-2 border-t border-slate-200">
              <div className="flex justify-between">
                <span>Sync Schedule:</span>
                <span className="text-slate-800 font-medium">{src.sync}</span>
              </div>
              <div className="flex justify-between">
                <span>Indexed Payload:</span>
                <span className="text-slate-800 font-medium">{src.docs}</span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button className="text-xs text-slate-900 hover:underline flex items-center gap-1 font-semibold">
                <RefreshCw className="w-3 h-3" /> Sync Now
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
