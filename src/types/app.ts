export type NavSection =
  | 'overview'
  | 'workflows'
  | 'agents'
  | 'executions'
  | 'integrations'
  | 'mcp'
  | 'templates'
  | 'credentials'
  | 'variables'
  | 'docs'
  | 'settings';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  bio: string;
  theme: 'light' | 'dark';
  planTier: string;
  monthlyRunLimit: number;
}

export interface FlowNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  config: Record<string, unknown>;
  disabled?: boolean;
  executionStatus?: 'succeeded' | 'failed' | 'skipped' | 'waiting_approval' | 'running';
}

export interface WorkflowNodeDTO {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: FlowNodeData;
}

export interface WorkflowEdgeDTO {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
  animated?: boolean;
}

export interface WorkflowRecord {
  id: number;
  name: string;
  description: string;
  status: 'draft' | 'active' | 'paused';
  nodesJson: WorkflowNodeDTO[];
  edgesJson: WorkflowEdgeDTO[];
  settingsJson: Record<string, unknown>;
  tagsJson: string[];
  version: number;
  webhookToken: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowVersionRecord {
  id: number;
  workflowId: number;
  version: number;
  nodesJson: WorkflowNodeDTO[];
  edgesJson: WorkflowEdgeDTO[];
  note: string;
  createdAt: string;
}

export interface AgentRecord {
  id: number;
  name: string;
  description: string;
  systemInstruction: string;
  modelProvider: string;
  modelName: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  temperature: number;
  maxSteps: number;
  timeoutSeconds: number;
  retryCount: number;
  outputFormat: 'text' | 'json' | 'markdown';
  toolsJson: string[];
  mcpServerIdsJson: number[];
  memoryEnabled: boolean;
  knowledgeBase: string;
  createdAt: string;
  updatedAt: string;
}

export interface CredentialRecord {
  id: number;
  name: string;
  serviceType: string;
  authType: 'api_key' | 'bearer' | 'webhook' | 'basic' | 'oauth2';
  maskedPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface VariableRecord {
  id: number;
  key: string;
  valueText: string;
  isSecret: boolean;
  description: string;
  updatedAt: string;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerRecord {
  id: number;
  name: string;
  description: string;
  transport: 'http_jsonrpc' | 'sse';
  endpointUrl: string;
  authType: 'none' | 'bearer' | 'api_key_header';
  credentialId: number | null;
  trustApproved: boolean;
  status: 'connected' | 'disconnected' | 'error';
  lastTestedAt: string | null;
  lastError: string | null;
  discoveredToolsJson: McpToolInfo[];
  enabledToolsJson: string[];
  updatedAt: string;
}

export interface McpCallLogRecord {
  id: number;
  serverId: number;
  toolName: string;
  argsJson: Record<string, unknown>;
  responseJson: unknown;
  status: 'success' | 'error';
  durationMs: number;
  errorMessage: string | null;
  createdAt: string;
}

export interface NodeExecResultDTO {
  nodeId: string;
  label: string;
  nodeType: string;
  status: 'succeeded' | 'failed' | 'skipped' | 'waiting_approval';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  input: unknown;
  output: unknown;
  error?: string;
  branchTaken?: string;
}

export interface ExecutionRecord {
  id: number;
  workflowId: number | null;
  workflowName: string;
  triggerType: string;
  status: 'queued' | 'running' | 'waiting_approval' | 'succeeded' | 'failed' | 'cancelled';
  inputJson: unknown;
  outputJson: unknown;
  nodeResultsJson: Record<string, NodeExecResultDTO>;
  logsJson: Array<{ timestamp: string; level: string; nodeId?: string; message: string }>;
  errorMessage: string | null;
  durationMs: number;
  pausedNodeId: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface TemplateRecord {
  id: number;
  authorName: string;
  title: string;
  description: string;
  category: string;
  tagsJson: string[];
  nodesJson: WorkflowNodeDTO[];
  edgesJson: WorkflowEdgeDTO[];
  requiredIntegrationsJson: string[];
  isPublic: boolean;
  shareToken: string;
  cloneCount: number;
  createdAt: string;
}

export interface UserIntegrationState {
  id: number;
  integrationId: string;
  status: string;
  credentialId: number | null;
  lastTestedAt: string | null;
  lastError: string | null;
}

export interface NotificationItem {
  id: number;
  type: 'approval' | 'error' | 'info';
  title: string;
  detail: string;
  timestamp: string;
}

export interface AuditLogRecord {
  id: number;
  action: string;
  resourceType: string;
  resourceId: string;
  detailsJson: Record<string, unknown>;
  createdAt: string;
}
