export type NavigationItem = 
  | 'dashboard'
  | 'setup-copilot'
  | 'live-call'
  | 'twilio-center'
  | 'knowledge-base'
  | 'knowledge-graph'
  | 'data-sources'
  | 'tool-integrations'
  | 'prompt-management'
  | 'executives'
  | 'call-history'
  | 'analytics'
  | 'settings';

export type RetrievalStrategy = 
  | 'simple-rag'
  | 'knowledge-graph'
  | 'hybrid-rag-graph'
  | 'graph-rag'
  | 'semantic-search'
  | 'keyword-search'
  | 'hybrid-search';

export type CopilotIndustry = 
  | 'hospital-customer-care'
  | 'insurance-claims'
  | 'appointment-scheduling'
  | 'medical-billing'
  | 'laboratory-support'
  | 'pharmacy-support';

export interface Hospital {
  id: number;
  hospitalId: string;
  name: string;
  city: string | null;
  specialty: string | null;
  networkStatus: string | null;
  rating: number | null;
}

export interface Appointment {
  id: number;
  customerId: number;
  hospitalId: number | null;
  hospitalName?: string;
  specialty: string;
  preferredDate: string | null;
  preferredTime: string | null;
  status: 'Scheduled' | 'Rescheduled' | 'Cancelled' | 'Completed';
  notes?: string | null;
}

export interface MedicalHistoryEntry {
  id: number;
  condition: string | null;
  specialty: string | null;
  recordedDate: string | null;
  notes: string | null;
}

export type Intent = 'appointment_booking' | 'billing_insurance_inquiry' | 'general_inquiry';

export interface PatientProfile {
  id: string; // DB row id as a string, '' if unidentified
  clientId: string; // business-facing id, e.g. 'CL0001'
  name: string;
  age: number | null;
  gender: string;
  location: string;
  phone: string;
  email: string;
  policyTier: string;
  sumInsured: number;
  preferredNetwork: string;
  lastClaimDate: string;
  isAuthenticated: boolean;
  recentAppointments: Appointment[];
  recentInteractions: {
    id: string;
    date: string;
    summary: string;
    agentName: string;
    channel: string;
  }[];
}

export interface TranscriptMessage {
  id: string;
  sender: 'customer' | 'executive' | 'ai-note';
  text: string;
  timestamp: string;
  confidence?: number;
  detectedIntent?: string;
}

export interface ToolExecution {
  id: string;
  toolName: string;
  description: string;
  timestamp: string;
  input: Record<string, any>;
  output: Record<string, any>;
  status: 'pending' | 'success' | 'failed';
  latencyMs: number;
}

export interface GroundedDocSource {
  id: string;
  title: string;
  sourceType: 'PDF' | 'SOP' | 'Insurance Policy' | 'Knowledge Graph' | 'FHIR API';
  chunkContent: string;
  confidenceScore: number;
}

export interface AISuggestion {
  intent: string;
  confidence: number;
  needsAuth: boolean;
  suggestedReplies: {
    id: string;
    text: string;
    type: 'direct' | 'empathic' | 'formal';
    reason: string;
  }[];
  suggestedQuestions: string[];
  recommendedActions: {
    id: string;
    label: string;
    toolName: string;
    payload: Record<string, any>;
    status: 'ready' | 'executed' | 'running';
  }[];
  groundedSources: GroundedDocSource[];
  nextProbableQuestion: string;
}

export interface CallSession {
  id: string;
  customerName: string;
  customerPhone: string;
  patientId: string;
  startTime: string;
  durationSeconds: number;
  status: 'ringing' | 'active' | 'on-hold' | 'transferred' | 'ended';
  executiveName: string;
  category: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  authStatus: 'unverified' | 'otp-sent' | 'verified';
  transcript: TranscriptMessage[];
  currentSuggestion?: AISuggestion;
  toolExecutions: ToolExecution[];
  notes: string[];
}

export interface PostCallSummary {
  callId: string;
  patientName: string;
  duration: string;
  primaryIntent: string;
  issueSummary: string;
  resolutionStatus: 'Resolved' | 'Follow-up Needed' | 'Escalated';
  toolsInvoked: string[];
  groundedSourcesUsed: string[];
  sentimentScore: number; // 0 to 100
  csatEstimate: number; // 1 to 5 stars
  actionItems: string[];
  followUpRequired: boolean;
  executiveNotes: string;
}

export interface CopilotConfig {
  id: string;
  name: string;
  description: string;
  companyName: string;
  industry: CopilotIndustry;
  useCase: string;
  retrievalStrategy: RetrievalStrategy;
  chunkSize: number;
  chunkOverlap: number;
  embeddingModel: string;
  llmModel: string;
  ocrEnabled: boolean;
  tableExtractionEnabled: boolean;
  enabledTools: string[];
  status: 'draft' | 'deploying' | 'active';
  deployedAt?: string;
}

export interface KnowledgeDocument {
  id: string;
  fileName: string;
  fileSize: string;
  fileType: 'pdf' | 'csv' | 'excel' | 'docx' | 'txt';
  chunksCount: number;
  indexedAt: string;
  status: 'indexing' | 'indexed' | 'error';
  category: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'Patient' | 'Doctor' | 'Department' | 'Policy' | 'SOP' | 'Condition' | 'Insurance';
  properties: Record<string, any>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationship: string;
}

export interface ToolIntegration {
  id: string;
  name: string;
  category: 'Authentication' | 'Scheduling' | 'Insurance' | 'Clinical' | 'Billing' | 'Communication';
  description: string;
  isEnabled: boolean;
  inputSchema: string;
  outputSchema: string;
  lastUsed?: string;
}

export interface PromptConfig {
  systemPrompt: string;
  businessRules: string;
  complianceInstructions: string;
  toneStyle: 'empathic' | 'professional' | 'concise';
  greetingStyle: string;
  escalationRules: string;
}
