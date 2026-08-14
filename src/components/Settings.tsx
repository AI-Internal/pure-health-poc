import React from 'react';
import { Settings as SettingsIcon, ShieldCheck, Key, Database, Cpu } from 'lucide-react';

export const Settings: React.FC = () => {
  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
            Platform Config
          </span>
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-slate-800" />
          System Settings & Model Configurations
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Manage LLM engine selection, vector databases, security policies, and RBAC roles.
        </p>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-5 shadow-2xs text-xs">
        <div>
          <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-slate-800" />
            AI Model Engine Selection
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 bg-slate-100 border-2 border-slate-900 rounded-xl space-y-1">
              <div className="flex items-center justify-between font-bold text-slate-900">
                <span>Google Gemini 2.5 Flash</span>
                <span className="bg-slate-900 text-white text-[9px] px-2 py-0.5 rounded font-bold">Active</span>
              </div>
              <p className="text-slate-600 text-[11px]">Recommended model for ultra-low latency streaming during live calls (&lt;150ms).</p>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1 opacity-80">
              <div className="font-bold text-slate-700">Google Gemini 2.5 Pro</div>
              <p className="text-slate-500 text-[11px]">Best for complex multi-page medical chart analysis.</p>
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-800" />
            Vector Database Index Engine
          </h3>
          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2">
            <div className="flex items-center justify-between font-semibold text-slate-800">
              <span>Primary Vector Store: Chroma / Hybrid RAG Index</span>
              <span className="text-slate-800 bg-slate-200 font-mono text-[11px] font-bold px-2 py-0.5 rounded">12,480 Vectors</span>
            </div>
            <p className="text-slate-500 text-[11px]">
              Supported stores: Pinecone, Qdrant, Milvus, Weaviate, Neo4j Knowledge Graph.
            </p>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2">
          <h3 className="font-bold text-xs text-slate-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-800" />
            HIPAA Security & Audit Logging
          </h3>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            All transcript streaming and tool execution data are encrypted in transit (TLS 1.3) and at rest (AES-256). PII/PHI masking is enabled prior to sending model payloads.
          </p>
        </div>
      </div>
    </div>
  );
};

