import React, { useState } from 'react';
import { Sliders, Save, CheckCircle2, ShieldAlert } from 'lucide-react';
import { mockPromptConfig } from '../data/mockData';
import { PromptConfig } from '../types';

export const PromptManagement: React.FC = () => {
  const [config, setConfig] = useState<PromptConfig>(mockPromptConfig);
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = () => {
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              System Directives
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Sliders className="w-6 h-6 text-slate-800" />
            Prompt Management & Healthcare Compliance
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Customize system instruction guidelines, tone, HIPAA compliance constraints, and escalation policies.
          </p>
        </div>

        <button
          onClick={handleSave}
          className="flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0"
        >
          {isSaved ? <CheckCircle2 className="w-4 h-4 text-white" /> : <Save className="w-4 h-4" />}
          {isSaved ? 'Prompts Saved!' : 'Save System Prompts'}
        </button>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-5 shadow-2xs text-xs">
        <div>
          <label className="block text-slate-700 font-bold mb-1.5">System Prompt Directive</label>
          <textarea
            rows={5}
            value={config.systemPrompt}
            onChange={(e) => setConfig({ ...config, systemPrompt: e.target.value })}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-800 focus:outline-none focus:border-slate-800 font-mono text-[11px] leading-relaxed resize-none"
          />
        </div>

        <div>
          <label className="block text-slate-700 font-bold mb-1.5">Business & Policy Rules</label>
          <textarea
            rows={3}
            value={config.businessRules}
            onChange={(e) => setConfig({ ...config, businessRules: e.target.value })}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 focus:outline-none focus:border-slate-800 resize-none"
          />
        </div>

        <div className="p-4 bg-rose-50/60 border border-rose-200 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-rose-800 font-bold">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            HIPAA Healthcare Compliance Constraints
          </div>
          <textarea
            rows={3}
            value={config.complianceInstructions}
            onChange={(e) => setConfig({ ...config, complianceInstructions: e.target.value })}
            className="w-full bg-white border border-rose-200 rounded-xl p-3 text-slate-800 focus:outline-none focus:border-rose-500 resize-none font-mono text-[11px]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-slate-700 font-bold mb-1.5">Tone & Communication Style</label>
            <select
              value={config.toneStyle}
              onChange={(e) => setConfig({ ...config, toneStyle: e.target.value as any })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 focus:outline-none focus:border-slate-800"
            >
              <option value="empathic">Empathic & Reassuring (Recommended for Care)</option>
              <option value="professional">Strictly Professional & Formal</option>
              <option value="concise">Ultra Concise & Direct</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1.5">Escalation Trigger Rules</label>
            <input
              type="text"
              value={config.escalationRules}
              onChange={(e) => setConfig({ ...config, escalationRules: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 focus:outline-none focus:border-slate-800"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
