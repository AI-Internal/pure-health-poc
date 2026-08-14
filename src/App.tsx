import React, { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { SetupCopilotWizard } from './components/SetupCopilotWizard';
import { LiveCallScreen } from './components/LiveCallScreen';
import { CustomerCallWidget } from './components/CustomerCallWidget';
import { TwilioCallCenter } from './components/TwilioCallCenter';
import { KnowledgeBase } from './components/KnowledgeBase';
import { KnowledgeGraphExplorer } from './components/KnowledgeGraphExplorer';
import { DataSources } from './components/DataSources';
import { ToolIntegrations } from './components/ToolIntegrations';
import { PromptManagement } from './components/PromptManagement';
import { Executives } from './components/Executives';
import { CallHistory } from './components/CallHistory';
import { Analytics } from './components/Analytics';
import { Settings } from './components/Settings';
import { NavigationItem, PostCallSummary } from './types';
import { mockCopilots } from './data/mockData';

// The customer-facing call widget is a completely separate, chrome-less surface
// (no Header/Sidebar/dashboard) reached via a distinct URL -- there's no router in
// this app, so a query param is the simplest split.
const IS_CUSTOMER_PORTAL =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('portal') === 'customer';

export default function App() {
  if (IS_CUSTOMER_PORTAL) return <CustomerCallWidget />;
  return <AgentApp />;
}

function AgentApp() {
  const [activeTab, setActiveTab] = useState<NavigationItem>('dashboard');
  const [isCallActive, setIsCallActive] = useState<boolean>(false);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [pendingCallId, setPendingCallId] = useState<string | null>(null);
  const [activeCopilotName, setActiveCopilotName] = useState<string>(mockCopilots[0].name);

  // Poll for an incoming customer call (mirrors the existing Twilio config poll
  // pattern) while no call is already in progress.
  useEffect(() => {
    if (isCallActive) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch('/api/call/pending');
        const data = await res.json();
        if (!cancelled) setPendingCallId(data.callId || null);
      } catch {
        // ignore transient poll failures
      }
    };

    poll();
    const interval = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isCallActive]);

  const handleAcceptCall = async () => {
    if (!pendingCallId) return;
    try {
      await fetch('/api/call/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callId: pendingCallId }),
      });
      setActiveCallId(pendingCallId);
      setPendingCallId(null);
      setIsCallActive(true);
      setActiveTab('live-call');
    } catch (err) {
      console.error('Failed to accept call:', err);
    }
  };

  const handleRejectCall = async () => {
    if (!pendingCallId) return;
    const callId = pendingCallId;
    setPendingCallId(null); // optimistic -- hide the banner immediately
    try {
      await fetch('/api/call/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callId }),
      });
    } catch (err) {
      console.error('Failed to reject call:', err);
    }
  };

  // End call callback
  const handleEndCall = (_summary: PostCallSummary | null) => {
    setIsCallActive(false);
    setActiveCallId(null);
    setActiveTab('call-history');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col font-sans selection:bg-slate-900 selection:text-white">
      {/* Incoming Call banner */}
      {pendingCallId && !isCallActive && (
        <div className="fixed top-4 right-4 z-50 bg-white border border-slate-200 shadow-2xl rounded-2xl p-4 w-80 space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
            <span className="font-bold text-slate-900 text-sm">Incoming Call</span>
          </div>
          <p className="text-xs text-slate-500">A customer is waiting to speak with an agent.</p>
          <div className="flex items-center gap-2">
            <button
              onClick={handleRejectCall}
              className="flex-1 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold rounded-xl text-xs transition-colors"
            >
              Reject
            </button>
            <button
              onClick={handleAcceptCall}
              className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition-colors"
            >
              Accept Call
            </button>
          </div>
        </div>
      )}

      {/* Global PureHealth Header */}
      <Header
        activeCopilotName={activeCopilotName}
        isCallActive={isCallActive}
        onOpenLiveCall={() => setActiveTab('live-call')}
      />

      <div className="flex flex-1 overflow-hidden">
        {/* Left Navigation Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          isCallActive={isCallActive}
        />

        {/* Main Content Body */}
        <main className="flex-1 overflow-y-auto bg-[#F8F9FA]">
          {activeTab === 'dashboard' && (
            <Dashboard onNavigate={(tab) => setActiveTab(tab)} />
          )}

          {activeTab === 'setup-copilot' && (
            <SetupCopilotWizard
              onDeploySuccess={() => {
                setActiveCopilotName('Custom Deployed Healthcare Copilot');
                setActiveTab('dashboard');
              }}
            />
          )}

          {activeTab === 'live-call' && activeCallId && (
            <LiveCallScreen callId={activeCallId} onEndCall={handleEndCall} />
          )}

          {activeTab === 'twilio-center' && <TwilioCallCenter />}

          {activeTab === 'knowledge-base' && <KnowledgeBase />}

          {activeTab === 'knowledge-graph' && <KnowledgeGraphExplorer />}

          {activeTab === 'data-sources' && <DataSources />}

          {activeTab === 'tool-integrations' && <ToolIntegrations />}

          {activeTab === 'prompt-management' && <PromptManagement />}

          {activeTab === 'executives' && <Executives />}

          {activeTab === 'call-history' && <CallHistory />}

          {activeTab === 'analytics' && <Analytics />}

          {activeTab === 'settings' && <Settings />}
        </main>
      </div>
    </div>
  );
}
