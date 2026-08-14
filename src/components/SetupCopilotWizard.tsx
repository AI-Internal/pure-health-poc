import React, { useState } from 'react';
import {
  CheckCircle2,
  Bot,
  FileText,
  Database,
  Sliders,
  Wrench,
  Rocket,
  Upload,
  Layers,
  Sparkles,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { CopilotIndustry, RetrievalStrategy } from '../types';

interface WizardProps {
  onDeploySuccess: () => void;
}

export const SetupCopilotWizard: React.FC<WizardProps> = ({ onDeploySuccess }) => {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isDeploying, setIsDeploying] = useState<boolean>(false);
  const [deployProgress, setDeployProgress] = useState<number>(0);

  // Form State
  const [copilotName, setCopilotName] = useState('PureHealth Inbound Care Copilot');
  const [companyName, setCompanyName] = useState('PureHealth Health System');
  const [industry, setIndustry] = useState<CopilotIndustry>('hospital-customer-care');
  const [useCase, setUseCase] = useState('Appointment booking, insurance verification & clinical triage assistance');
  const [description, setDescription] = useState('Real-time AI assistant listening to incoming caller requests and assisting human executives.');

  // Knowledge Sources Selection
  const [selectedConnectors, setSelectedConnectors] = useState<string[]>(['PDF Uploads', 'FHIR APIs', 'SQL Database', 'SharePoint']);

  // Retrieval Strategy
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid-rag-graph');

  // Chunking
  const [chunkSize, setChunkSize] = useState<number>(512);
  const [chunkOverlap, setChunkOverlap] = useState<number>(64);
  const [llmModel, setLlmModel] = useState('gemini-3.6-flash');
  const [embeddingModel, setEmbeddingModel] = useState('gemini-embedding-2-preview');
  const [ocrEnabled, setOcrEnabled] = useState(true);
  const [tableExtraction, setTableExtraction] = useState(true);

  // Tools
  const [enabledTools, setEnabledTools] = useState<string[]>([
    'Customer Authentication',
    'Appointment Booking',
    'Rescheduling',
    'Insurance Lookup',
    'Claim Status',
    'Doctor Availability',
    'Lab Reports',
    'SMS Confirmation',
  ]);

  const toggleTool = (tool: string) => {
    setEnabledTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  };

  const toggleConnector = (connector: string) => {
    setSelectedConnectors((prev) =>
      prev.includes(connector) ? prev.filter((c) => c !== connector) : [...prev, connector]
    );
  };

  const handleDeploy = () => {
    setIsDeploying(true);
    let p = 0;
    const interval = setInterval(() => {
      p += 20;
      setDeployProgress(p);
      if (p >= 100) {
        clearInterval(interval);
        setTimeout(() => {
          setIsDeploying(false);
          onDeploySuccess();
        }, 600);
      }
    }, 400);
  };

  const strategyDescriptions: Record<RetrievalStrategy, { title: string; advantage: string }> = {
    'simple-rag': {
      title: 'Simple RAG',
      advantage: 'Basic vector cosine similarity search. Fast and lightweight for simple FAQs.',
    },
    'knowledge-graph': {
      title: 'Knowledge Graph Only',
      advantage: 'Structured graph traversal. Best for multi-entity relational relationships (Doctor -> Department -> Policy).',
    },
    'hybrid-rag-graph': {
      title: 'Hybrid RAG + Knowledge Graph (Recommended)',
      advantage: 'Combines vector semantic similarity with graph entity relations for highest grounded accuracy (99%+).',
    },
    'graph-rag': {
      title: 'GraphRAG',
      advantage: 'Hierarchical community summary graphs with semantic RAG chunks for deep reasoning.',
    },
    'semantic-search': {
      title: 'Pure Semantic Search',
      advantage: 'Uses dense neural embeddings to find conceptual matches regardless of keyword overlap.',
    },
    'keyword-search': {
      title: 'Keyword Search (BM25)',
      advantage: 'Exact term matching for medical codes (ICD-10, CPT, Policy IDs).',
    },
    'hybrid-search': {
      title: 'Hybrid Search (Sparse + Dense)',
      advantage: 'Fuses keyword precision with semantic embeddings for balanced retrieval.',
    },
  };

  const steps = [
    { num: 1, label: 'Create Copilot', icon: Bot },
    { num: 2, label: 'Knowledge Config', icon: FileText },
    { num: 3, label: 'Retrieval Strategy', icon: Layers },
    { num: 4, label: 'Chunking & Models', icon: Sliders },
    { num: 5, label: 'Tool Integrations', icon: Wrench },
    { num: 6, label: 'Review & Deploy', icon: Rocket },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
            Copilot Provisioning
          </span>
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900">Setup Healthcare AI Copilot</h2>
        <p className="text-xs text-slate-500 mt-1">
          Configure real-time speech intelligence, knowledge base pipelines, and enterprise tool execution.
        </p>
      </div>

      {/* Stepper Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 bg-white p-2.5 rounded-2xl border border-slate-200/80 shadow-2xs">
        {steps.map((s) => {
          const Icon = s.icon;
          const isDone = currentStep > s.num;
          const isCurrent = currentStep === s.num;

          return (
            <button
              key={s.num}
              onClick={() => setCurrentStep(s.num)}
              className={`p-2.5 rounded-xl text-left transition-all border ${
                isCurrent
                  ? 'bg-slate-900 border-slate-800 text-white font-bold shadow-xs'
                  : isDone
                  ? 'bg-slate-100 border-slate-200 text-slate-800 font-semibold'
                  : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                ) : (
                  <Icon className={`w-3.5 h-3.5 ${isCurrent ? 'text-white' : 'text-slate-400'}`} />
                )}
                <span className="text-[10px] uppercase font-bold tracking-wider">Step {s.num}</span>
              </div>
              <div className="text-xs truncate font-medium">{s.label}</div>
            </button>
          );
        })}
      </div>

      {/* STEP CONTENT CONTAINER */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs min-h-[420px] flex flex-col justify-between">
        {/* STEP 1: CREATE COPILOT */}
        {currentStep === 1 && (
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bot className="w-5 h-5 text-slate-800" />
              Step 1: Copilot Profile & Identity
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Copilot Name *</label>
                <input
                  type="text"
                  value={copilotName}
                  onChange={(e) => setCopilotName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Company / Health System Name *</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Industry Domain</label>
                <select
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value as CopilotIndustry)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                >
                  <option value="hospital-customer-care">Hospital Customer Care</option>
                  <option value="insurance-claims">Insurance Claims & Coverage</option>
                  <option value="appointment-scheduling">Appointment & Roster Scheduling</option>
                  <option value="medical-billing">Medical Billing & Claims</option>
                  <option value="laboratory-support">Laboratory & Diagnostics Support</option>
                  <option value="pharmacy-support">Pharmacy & Prescription Refill</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Primary Use Case</label>
                <input
                  type="text"
                  value={useCase}
                  onChange={(e) => setUseCase(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-slate-600 font-medium mb-1">Description & Role Scope</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800 resize-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: KNOWLEDGE SOURCES */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-5 h-5 text-slate-800" />
              Step 2: Connect Knowledge Sources & Data Pipelines
            </h3>

            <div className="space-y-4 text-xs">
              {/* File Dropzone */}
              <div className="border-2 border-dashed border-slate-200 hover:border-slate-400 bg-slate-50 p-6 rounded-2xl text-center space-y-2 cursor-pointer transition-colors">
                <Upload className="w-8 h-8 text-slate-700 mx-auto" />
                <div className="font-semibold text-slate-800">Drag and drop document files (PDF, CSV, Excel, DOCX, TXT)</div>
                <div className="text-slate-400 text-[11px]">Supports OCR for scanned medical reports and image tables</div>
              </div>

              {/* Data Connectors */}
              <div>
                <div className="font-semibold text-slate-700 mb-2">Connect Enterprise Data Sources</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    'Google Drive',
                    'OneDrive',
                    'SharePoint',
                    'Amazon S3',
                    'Azure Blob',
                    'PostgreSQL',
                    'Snowflake',
                    'FHIR APIs',
                    'HL7 APIs',
                    'MongoDB',
                    'REST APIs',
                    'Internal Wikis',
                  ].map((connector) => {
                    const isSelected = selectedConnectors.includes(connector);
                    return (
                      <button
                        key={connector}
                        onClick={() => toggleConnector(connector)}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition-all ${
                          isSelected
                            ? 'bg-slate-900 border-slate-800 text-white font-semibold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{connector}</span>
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: RETRIEVAL STRATEGY */}
        {currentStep === 3 && (
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-slate-800" />
              Step 3: Choose Information Retrieval Strategy
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {(Object.keys(strategyDescriptions) as RetrievalStrategy[]).map((key) => {
                const info = strategyDescriptions[key];
                const isSelected = strategy === key;

                return (
                  <div
                    key={key}
                    onClick={() => setStrategy(key)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-slate-100 border-slate-900 text-slate-900 shadow-xs font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="font-bold text-slate-800 flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full ${isSelected ? 'bg-slate-900' : 'bg-slate-300'}`} />
                        {info.title}
                      </div>
                      {isSelected && <span className="text-[10px] font-bold text-slate-900 bg-slate-200 border border-slate-300 px-2 py-0.5 rounded-full">Selected</span>}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{info.advantage}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 4: CHUNKING & MODELS */}
        {currentStep === 4 && (
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-slate-800" />
              Step 4: Vector Index & Model Configuration
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Chunk Size (Tokens)</label>
                <input
                  type="number"
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Chunk Overlap (Tokens)</label>
                <input
                  type="number"
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Embedding Model</label>
                <select
                  value={embeddingModel}
                  onChange={(e) => setEmbeddingModel(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                >
                  <option value="gemini-embedding-2-preview">Google Gemini Embedding 2 Preview</option>
                  <option value="text-embedding-3-large">OpenAI Text Embedding 3 Large</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">LLM Model Engine</label>
                <select
                  value={llmModel}
                  onChange={(e) => setLlmModel(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 focus:outline-none focus:border-slate-800"
                >
                  <option value="gemini-2.5-flash">Google Gemini 2.5 Flash (Recommended for Live Speed)</option>
                  <option value="gemini-2.5-pro">Google Gemini 2.5 Pro</option>
                </select>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  checked={ocrEnabled}
                  onChange={(e) => setOcrEnabled(e.target.checked)}
                  className="rounded border-slate-300 accent-slate-900 cursor-pointer"
                />
                <div>
                  <div className="font-semibold text-slate-800">OCR Scanned Document Extraction</div>
                  <div className="text-[10px] text-slate-400">Automatically OCR scanned PDFs and images</div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  checked={tableExtraction}
                  onChange={(e) => setTableExtraction(e.target.checked)}
                  className="rounded border-slate-300 accent-slate-900 cursor-pointer"
                />
                <div>
                  <div className="font-semibold text-slate-800">Structured Table Extraction</div>
                  <div className="text-[10px] text-slate-400">Extract doctor rosters and price matrices into structured JSON</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: TOOL CONFIGURATION */}
        {currentStep === 5 && (
          <div className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-5 h-5 text-slate-800" />
              Step 5: Enable Copilot Action Tools
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 text-xs">
              {[
                'Customer Authentication',
                'Appointment Booking',
                'Appointment Cancellation',
                'Rescheduling',
                'Insurance Lookup',
                'Claim Status',
                'Policy Validation',
                'Doctor Availability',
                'Lab Reports',
                'Patient Search',
                'Prescription Lookup',
                'Payment Gateway',
                'Ticket Creation',
                'Email Notification',
                'SMS Confirmation',
                'Knowledge Base Search',
              ].map((tool) => {
                const isEnabled = enabledTools.includes(tool);
                return (
                  <button
                    key={tool}
                    onClick={() => toggleTool(tool)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      isEnabled
                        ? 'bg-slate-900 border-slate-800 text-white font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="truncate">{tool}</span>
                      <div className={`w-2 h-2 rounded-full ${isEnabled ? 'bg-white' : 'bg-slate-300'}`} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 6: REVIEW & DEPLOY */}
        {currentStep === 6 && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Rocket className="w-5 h-5 text-slate-800" />
              Step 6: Deploy Copilot & Initialize Pipeline
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 p-5 rounded-2xl border border-slate-200">
              <div>
                <span className="text-slate-400 font-medium">Copilot Name:</span>
                <div className="font-bold text-slate-800">{copilotName}</div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Domain & Health System:</span>
                <div className="font-bold text-slate-800">{companyName} ({industry})</div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Retrieval Strategy:</span>
                <div className="font-bold text-slate-900">{strategy}</div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">LLM Engine:</span>
                <div className="font-bold text-slate-800">{llmModel}</div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Active Connectors:</span>
                <div className="font-medium text-slate-700">{selectedConnectors.join(', ')}</div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Enabled Tools:</span>
                <div className="font-medium text-slate-700">{enabledTools.length} Tools Configured</div>
              </div>
            </div>

            {isDeploying ? (
              <div className="space-y-3 p-6 bg-slate-50 rounded-2xl border border-slate-200 text-center">
                <div className="flex items-center justify-center gap-2 text-slate-900 font-bold text-sm">
                  <Sparkles className="w-5 h-5 animate-spin text-slate-800" />
                  Building Ingestion Pipeline & Generating Embeddings...
                </div>
                <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-slate-900 h-full transition-all duration-300"
                    style={{ width: `${deployProgress}%` }}
                  />
                </div>
                <div className="text-xs text-slate-500 font-mono">{deployProgress}% Completed - Indexing Graph & RAG Chunks</div>
              </div>
            ) : null}
          </div>
        )}

        {/* BOTTOM NAVIGATION BUTTONS */}
        <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
          <button
            onClick={() => setCurrentStep((p) => Math.max(1, p - 1))}
            disabled={currentStep === 1 || isDeploying}
            className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl disabled:opacity-40 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Previous
          </button>

          {currentStep < 6 ? (
            <button
              onClick={() => setCurrentStep((p) => Math.min(6, p + 1))}
              className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors"
            >
              Continue to Step {currentStep + 1}
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleDeploy}
              disabled={isDeploying}
              className="flex items-center gap-2 px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs rounded-xl shadow-xs transition-colors"
            >
              <Rocket className="w-4 h-4 text-white" />
              Deploy Copilot Now
            </button>
          )}
        </div>
      </div>
    </div>
  );

};
