import {
  CopilotConfig,
  KnowledgeDocument,
  GraphNode,
  GraphEdge,
  ToolIntegration,
  PromptConfig,
  CallSession,
  PostCallSummary,
} from '../types';

export const mockCopilots: CopilotConfig[] = [
  {
    id: 'COP-01',
    name: 'PureHealth General Inbound Care Copilot',
    description: 'Primary AI assistant for inpatient/outpatient scheduling, insurance verification, and billing inquiries.',
    companyName: 'PureHealth Care System',
    industry: 'hospital-customer-care',
    useCase: 'Hospital Customer Care & Patient Triage',
    retrievalStrategy: 'hybrid-rag-graph',
    chunkSize: 512,
    chunkOverlap: 64,
    embeddingModel: 'gemini-embedding-2-preview',
    llmModel: 'gemini-3.6-flash',
    ocrEnabled: true,
    tableExtractionEnabled: true,
    enabledTools: [
      'auth_customer',
      'get_insurance_claim',
      'get_doctor_availability',
      'reschedule_appointment',
      'book_appointment',
      'get_lab_reports',
      'query_knowledge_graph',
      'send_sms_confirmation',
    ],
    status: 'active',
    deployedAt: '2026-07-01',
  },
  {
    id: 'COP-02',
    name: 'Prescription & Pharmacy Refill Copilot',
    description: 'Dedicated agent for handling prescription refill requests, co-pay inquiries, and pharmacy routing.',
    companyName: 'PureHealth Specialty Pharmacy',
    industry: 'pharmacy-support',
    useCase: 'Pharmacy & Drug Authorization',
    retrievalStrategy: 'graph-rag',
    chunkSize: 256,
    chunkOverlap: 32,
    embeddingModel: 'gemini-embedding-2-preview',
    llmModel: 'gemini-3.6-flash',
    ocrEnabled: true,
    tableExtractionEnabled: false,
    enabledTools: ['auth_customer', 'prescription_lookup', 'send_sms_confirmation'],
    status: 'active',
    deployedAt: '2026-06-15',
  },
];

export const mockDocuments: KnowledgeDocument[] = [
  {
    id: 'DOC-01',
    fileName: 'PureHealth_Appointment_Cancellation_Policy_2026.pdf',
    fileSize: '2.4 MB',
    fileType: 'pdf',
    chunksCount: 48,
    indexedAt: '2026-07-10 09:30 AM',
    status: 'indexed',
    category: 'Hospital SOPs',
  },
  {
    id: 'DOC-02',
    fileName: 'Aetna_Select_Healthcare_Coverage_Guidelines_2026.pdf',
    fileSize: '5.1 MB',
    fileType: 'pdf',
    chunksCount: 112,
    indexedAt: '2026-07-12 11:15 AM',
    status: 'indexed',
    category: 'Insurance Policies',
  },
  {
    id: 'DOC-03',
    fileName: 'Doctor_Schedules_Cardiology_Q3_2026.xlsx',
    fileSize: '840 KB',
    fileType: 'excel',
    chunksCount: 32,
    indexedAt: '2026-07-20 04:00 PM',
    status: 'indexed',
    category: 'Scheduling & Roster',
  },
  {
    id: 'DOC-04',
    fileName: 'FHIR_HL7_Lab_Result_Reference_Codes.csv',
    fileSize: '1.2 MB',
    fileType: 'csv',
    chunksCount: 64,
    indexedAt: '2026-07-22 02:45 PM',
    status: 'indexed',
    category: 'Clinical Systems',
  },
  {
    id: 'DOC-05',
    fileName: 'Patient_Authentication_HIPAA_Standard.docx',
    fileSize: '310 KB',
    fileType: 'docx',
    chunksCount: 18,
    indexedAt: '2026-07-25 10:00 AM',
    status: 'indexed',
    category: 'Compliance',
  },
];

export const mockGraphNodes: GraphNode[] = [
  { id: 'PAT-88231', label: 'Eleanor Vance (Patient)', type: 'Patient', properties: { mrn: 'MRN-902384', dob: '1982-05-14' } },
  { id: 'DOC-101', label: 'Dr. Sarah Jenkins', type: 'Doctor', properties: { specialty: 'Cardiology', department: 'Heart & Vascular' } },
  { id: 'DOC-102', label: 'Dr. Michael Chen', type: 'Doctor', properties: { specialty: 'Internal Medicine', department: 'Primary Care' } },
  { id: 'POL-AETNA', label: 'Aetna Gold PPO Plan', type: 'Insurance', properties: { deductible: '$350', copay: '$25' } },
  { id: 'SOP-24H', label: '24-Hour Reschedule Policy', type: 'SOP', properties: { fee: '$0 if >24h notice', gracePeriod: '2 hours' } },
  { id: 'DEP-CARDIO', label: 'Cardiology Department', type: 'Department', properties: { location: 'Building B, 3rd Floor' } },
  { id: 'COND-ECG', label: 'Cardiac Monitoring (ECG)', type: 'Condition', properties: { icd10: 'Z01.810' } },
];

export const mockGraphEdges: GraphEdge[] = [
  { id: 'e1', source: 'PAT-88231', target: 'POL-AETNA', relationship: 'COVERED_BY' },
  { id: 'e2', source: 'PAT-88231', target: 'DOC-101', relationship: 'HAS_APPOINTMENT_WITH' },
  { id: 'e3', source: 'DOC-101', target: 'DEP-CARDIO', relationship: 'BELONGS_TO' },
  { id: 'e4', source: 'DOC-101', target: 'SOP-24H', relationship: 'GOVERNED_BY_POLICY' },
  { id: 'e5', source: 'POL-AETNA', target: 'COND-ECG', relationship: 'COVERS_PROCEDURE_90%' },
];

export const mockTools: ToolIntegration[] = [
  {
    id: 'auth_customer',
    name: 'Customer Authentication API',
    category: 'Authentication',
    description: 'Validates DOB, Patient ID, Policy Number or dispatches 2FA SMS OTP to authenticate caller.',
    isEnabled: true,
    inputSchema: JSON.stringify({ patientId: 'string', dob: 'string', otpCode: 'string (optional)' }, null, 2),
    outputSchema: JSON.stringify({ status: 'authenticated | denied', token: 'string', verifiedFields: 'string[]' }, null, 2),
    lastUsed: '2 minutes ago',
  },
  {
    id: 'get_insurance_claim',
    name: 'Insurance Lookup & Claim Status',
    category: 'Insurance',
    description: 'Connects directly to payer API to verify coverage status, remaining deductible, and co-pay requirements.',
    isEnabled: true,
    inputSchema: JSON.stringify({ policyNumber: 'string', provider: 'string', procedureCode: 'string' }, null, 2),
    outputSchema: JSON.stringify({ isCovered: 'boolean', deductibleRemaining: 'number', copay: 'number', priorAuthRequired: 'boolean' }, null, 2),
    lastUsed: '5 minutes ago',
  },
  {
    id: 'get_doctor_availability',
    name: 'Doctor & Department Schedule API',
    category: 'Scheduling',
    description: 'Queries EMR/EHR calendar for real-time open appointment slots by doctor or specialty.',
    isEnabled: true,
    inputSchema: JSON.stringify({ doctorId: 'string', specialty: 'string', startDate: 'string', endDate: 'string' }, null, 2),
    outputSchema: JSON.stringify({ availableSlots: [{ date: 'string', time: 'string', doctorName: 'string' }] }, null, 2),
    lastUsed: '10 minutes ago',
  },
  {
    id: 'reschedule_appointment',
    name: 'Appointment Rescheduling Engine',
    category: 'Scheduling',
    description: 'Updates existing appointment in EHR, sends calendar invitation and triggers SMS confirmation.',
    isEnabled: true,
    inputSchema: JSON.stringify({ appointmentId: 'string', newDate: 'string', newTime: 'string' }, null, 2),
    outputSchema: JSON.stringify({ success: 'boolean', appointmentId: 'string', confirmedDateTime: 'string' }, null, 2),
    lastUsed: '1 hour ago',
  },
  {
    id: 'get_lab_reports',
    name: 'FHIR / EHR Lab Results Server',
    category: 'Clinical',
    description: 'Fetches recent laboratory results, diagnostic reports, and practitioner notes via FHIR standard.',
    isEnabled: true,
    inputSchema: JSON.stringify({ patientId: 'string', labCategory: 'string' }, null, 2),
    outputSchema: JSON.stringify({ reports: [{ testName: 'string', result: 'string', date: 'string', doctorComments: 'string' }] }, null, 2),
    lastUsed: '3 hours ago',
  },
  {
    id: 'send_sms_confirmation',
    name: 'SMS & Email Notification Gateway',
    category: 'Communication',
    description: 'Dispatches instant booking confirmation, directions, and prep instructions to patient device.',
    isEnabled: true,
    inputSchema: JSON.stringify({ phone: 'string', message: 'string' }, null, 2),
    outputSchema: JSON.stringify({ sent: 'boolean', messageId: 'string' }, null, 2),
    lastUsed: '10 minutes ago',
  },
];

export const mockPromptConfig: PromptConfig = {
  systemPrompt: `You are the real-time AI Copilot for PureHealth Customer Support Executives.
Your task is to assist human executives during phone calls with patients.
You must NEVER address the patient directly. Address the EXECUTIVE with suggestions, facts, and proposed actions.

KEY INSTRUCTIONS:
1. Detect caller intent immediately (e.g. Reschedule, Insurance Inquiry, Lab Report, Billing).
2. Check if authentication is required before revealing private medical history or altering records.
3. Provide 2-3 short, clear, professional responses for the executive to say out loud.
4. Recommend tool execution cards (e.g. Reschedule Appointment, Send SMS) with pre-filled parameters.
5. Provide grounded source quotes from hospital SOPs and insurance policy guidelines.`,
  businessRules: `- Patients must be authenticated via DOB or Policy Number before viewing lab reports or changing appointments.
- Appointments can be rescheduled without fee if done at least 24 hours prior.
- In-network Aetna Gold PPO cardiology consultations have a $25 co-pay once deductible is met.`,
  complianceInstructions: `HIPAA COMPLIANCE RULE:
- Do not log full Social Security Numbers or unmasked credit card numbers.
- Ensure caller identity verification before releasing PHI (Protected Health Information).`,
  toneStyle: 'empathic',
  greetingStyle: "Thank you for calling PureHealth Care. My name is [Executive Name]. How may I assist you today?",
  escalationRules: "Escalate to Senior Clinical Supervisor if caller reports chest pain, acute distress, or medical emergencies.",
};

export const sampleCallTranscripts = [
  {
    title: 'Appointment Reschedule & Insurance Query',
    transcript: [
      { sender: 'executive', text: 'Thank you for calling PureHealth Customer Support. My name is Alex. How can I help you today?' },
      { sender: 'customer', text: 'Hi Alex, my name is Eleanor Vance. I have a cardiology appointment with Dr. Sarah Jenkins next Wednesday, but I need to reschedule it to Friday morning if possible.' },
      { sender: 'customer', text: 'Also, can you tell me if my Aetna insurance covers this visit and what my copay will be?' },
    ],
  },
  {
    title: 'Lab Report Results Inquiry',
    transcript: [
      { sender: 'executive', text: 'Good morning, PureHealth Support. How may I assist you?' },
      { sender: 'customer', text: 'Hello, I had a blood test done at your main lab on Monday. I want to check if the results are ready and if Dr. Chen has reviewed them.' },
    ],
  },
];

export const mockPostCallSummary: PostCallSummary = {
  callId: 'CALL-2026-0891',
  patientName: 'Eleanor Vance',
  duration: '4m 12s',
  primaryIntent: 'Reschedule Appointment & Insurance Verification',
  issueSummary: 'Patient requested to move Cardiology appointment with Dr. Jenkins from Wednesday August 5th to Friday August 7th at 10:00 AM, and verified Aetna Gold PPO co-pay coverage.',
  resolutionStatus: 'Resolved',
  toolsInvoked: ['auth_customer', 'get_insurance_claim', 'get_doctor_availability', 'reschedule_appointment', 'send_sms_confirmation'],
  groundedSourcesUsed: ['PureHealth_Appointment_Cancellation_Policy_2026.pdf', 'Aetna_Select_Healthcare_Coverage_Guidelines_2026.pdf'],
  sentimentScore: 94,
  csatEstimate: 5,
  actionItems: [
    'Confirmed Friday August 7, 2026 at 10:00 AM Cardiology appointment.',
    'Dispatched SMS notification with driving directions to +1 (555) 382-9102.',
    'Verified $25 co-pay under Aetna Gold PPO in-network benefits.',
  ],
  followUpRequired: false,
  executiveNotes: 'Patient was very polite and pleased with quick resolution. Authentication completed seamlessly.',
};
