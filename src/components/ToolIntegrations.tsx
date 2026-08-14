import React, { useState } from 'react';
import { Wrench, CheckCircle2, Play, Code2, Plus } from 'lucide-react';
import { mockTools } from '../data/mockData';
import { ToolIntegration } from '../types';

export const ToolIntegrations: React.FC = () => {
  const [tools, setTools] = useState<ToolIntegration[]>(mockTools);
  const [selectedTool, setSelectedTool] = useState<ToolIntegration | null>(mockTools[0]);
  const [testPayload, setTestPayload] = useState<string>(mockTools[0].inputSchema);
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [isRunningTest, setIsRunningTest] = useState<boolean>(false);

  const toggleTool = (id: string) => {
    setTools((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isEnabled: !t.isEnabled } : t))
    );
  };

  const handleRunTest = async () => {
    if (!selectedTool) return;
    setIsRunningTest(true);
    setTestOutput(null);

    try {
      let parsedPayload = {};
      try {
        parsedPayload = JSON.parse(testPayload);
      } catch (e) {
        parsedPayload = { patientId: 'PAT-88231' };
      }

      const res = await fetch('/api/copilot/execute-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: selectedTool.id,
          payload: parsedPayload,
        }),
      });

      const data = await res.json();
      setTestOutput(JSON.stringify(data.output, null, 2));
    } catch (err) {
      setTestOutput('Error executing tool API test');
    } finally {
      setIsRunningTest(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              Function Calling
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Wrench className="w-6 h-6 text-slate-800" />
            AI Copilot Tool Integrations & Function Calling
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Configure backend APIs that the AI copilot can autonomously invoke or suggest to executives during calls.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Tool List (5 Cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-4 space-y-3 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Available Tools ({tools.length})</span>

          <div className="space-y-2">
            {tools.map((t) => {
              const isSelected = selectedTool?.id === t.id;

              return (
                <div
                  key={t.id}
                  onClick={() => {
                    setSelectedTool(t);
                    setTestPayload(t.inputSchema);
                    setTestOutput(null);
                  }}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-slate-100 border-slate-900 shadow-xs font-semibold'
                      : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900">{t.name}</span>
                    <input
                      type="checkbox"
                      checked={t.isEnabled}
                      onChange={(e) => {
                        e.stopPropagation();
                        toggleTool(t.id);
                      }}
                      className="rounded border-slate-300 accent-slate-900 cursor-pointer"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{t.description}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Schema Inspector & Test Runner (7 Cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-2xs text-xs">
          {selectedTool ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{selectedTool.name}</h3>
                  <span className="text-[10px] text-slate-800 font-mono font-bold">Tool ID: {selectedTool.id}</span>
                </div>
                <button
                  onClick={handleRunTest}
                  disabled={isRunningTest}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 text-white fill-white" />
                  {isRunningTest ? 'Executing...' : 'Run Tool Test'}
                </button>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1 tracking-wider">JSON Input Schema Payload</span>
                <textarea
                  rows={6}
                  value={testPayload}
                  onChange={(e) => setTestPayload(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-[11px] text-slate-800 focus:outline-none focus:border-slate-800 resize-none"
                />
              </div>

              {testOutput && (
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-800 block tracking-wider">Execution Output Result</span>
                  <pre className="bg-slate-50 border border-slate-200 p-3 rounded-xl font-mono text-[11px] text-slate-900 overflow-x-auto">
                    {testOutput}
                  </pre>
                </div>
              )}
            </>
          ) : (
            <div className="text-slate-400 text-center py-16">Select a tool from the list to inspect schema and run tests.</div>
          )}
        </div>
      </div>
    </div>
  );
};
