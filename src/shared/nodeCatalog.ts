export type NodeCategory = 'triggers' | 'logic' | 'ai' | 'integrations';

export interface NodeConfigField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number' | 'boolean' | 'json' | 'code' | 'agent_select' | 'credential_select' | 'mcp_select';
  placeholder?: string;
  defaultValue?: unknown;
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  help?: string;
}

export interface NodeDefinition {
  type: string;
  label: string;
  category: NodeCategory;
  description: string;
  icon: string;
  outputs: Array<{ id: string; label: string }>;
  hasInput: boolean;
  fields: NodeConfigField[];
  defaultConfig: Record<string, unknown>;
}

export const NODE_CATEGORY_META: Record<
  NodeCategory,
  { label: string; color: string; dotClass: string; badgeClass: string }
> = {
  triggers: {
    label: 'Triggers',
    color: '#0284C7',
    dotClass: 'bg-sky-600',
    badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800',
  },
  logic: {
    label: 'Logic & Data',
    color: '#D97706',
    dotClass: 'bg-amber-600',
    badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
  },
  ai: {
    label: 'AI & Agents',
    color: '#2563EB',
    dotClass: 'bg-blue-600',
    badgeClass: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800',
  },
  integrations: {
    label: 'Integrations',
    color: '#059669',
    dotClass: 'bg-emerald-600',
    badgeClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
  },
};

export const NODE_CATALOG: NodeDefinition[] = [
  // TRIGGERS
  {
    type: 'trigger_manual',
    label: 'Manual Trigger',
    category: 'triggers',
    description: 'Starts the workflow manually with custom JSON input.',
    icon: 'Play',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'samplePayload',
        label: 'Default Input Payload (JSON)',
        type: 'json',
        defaultValue: '{\n  "topic": "Weekly AI engineering digest",\n  "items": []\n}',
        help: 'Passed as trigger output when running from the editor.',
      },
    ],
    defaultConfig: {
      samplePayload: '{\n  "topic": "Weekly AI engineering digest",\n  "items": []\n}',
    },
  },
  {
    type: 'trigger_schedule',
    label: 'Schedule Trigger',
    category: 'triggers',
    description: 'Defines a recurring cron schedule for automated execution.',
    icon: 'Clock',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'cron', label: 'Cron Expression', type: 'text', placeholder: '0 9 * * 1-5', required: true },
      { key: 'timezone', label: 'Timezone', type: 'text', placeholder: 'UTC' },
      { key: 'payload', label: 'Trigger Payload (JSON)', type: 'json' },
    ],
    defaultConfig: { cron: '0 9 * * 1-5', timezone: 'UTC', payload: '{}' },
  },
  {
    type: 'trigger_webhook',
    label: 'Webhook Trigger',
    category: 'triggers',
    description: 'Receives HTTP POST payloads at the workflow webhook endpoint.',
    icon: 'Webhook',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'method',
        label: 'HTTP Method',
        type: 'select',
        options: [
          { value: 'POST', label: 'POST' },
          { value: 'GET', label: 'GET' },
        ],
      },
      { key: 'description', label: 'Expected Payload Notes', type: 'textarea' },
    ],
    defaultConfig: { method: 'POST', description: 'Accepts JSON body forwarded to downstream nodes.' },
  },
  {
    type: 'trigger_app_event',
    label: 'App Event Trigger',
    category: 'triggers',
    description: 'Triggers on an external application event forwarded via webhook.',
    icon: 'Radio',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'sourceApp', label: 'Application', type: 'text', placeholder: 'github' },
      { key: 'eventName', label: 'Event Name', type: 'text', placeholder: 'pull_request.opened' },
    ],
    defaultConfig: { sourceApp: 'github', eventName: 'push' },
  },
  {
    type: 'trigger_email',
    label: 'Email Trigger',
    category: 'triggers',
    description: 'Starts when an inbound email payload is posted to this workflow.',
    icon: 'Mail',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'fromFilter', label: 'Sender Filter', type: 'text', placeholder: 'alerts@example.com' },
      { key: 'subjectFilter', label: 'Subject Contains', type: 'text', placeholder: 'Report' },
      { key: 'samplePayload', label: 'Sample Email JSON', type: 'json' },
    ],
    defaultConfig: {
      fromFilter: '',
      subjectFilter: '',
      samplePayload: '{\n  "from": "team@example.com",\n  "subject": "Quarterly Summary PDF",\n  "body": "Please review attached Q4 highlights."\n}',
    },
  },
  {
    type: 'trigger_form',
    label: 'Form Submission',
    category: 'triggers',
    description: 'Triggers when a web form submits structured fields.',
    icon: 'ClipboardList',
    hasInput: false,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'formName', label: 'Form Name', type: 'text', placeholder: 'Intake Form' },
      { key: 'samplePayload', label: 'Sample Submission (JSON)', type: 'json' },
    ],
    defaultConfig: {
      formName: 'Intake Form',
      samplePayload: '{\n  "name": "Alex Rivera",\n  "email": "alex@example.com",\n  "message": "Need help automating weekly reports."\n}',
    },
  },

  // LOGIC
  {
    type: 'logic_if',
    label: 'IF Condition',
    category: 'logic',
    description: 'Routes execution down True or False branch based on a rule.',
    icon: 'GitBranch',
    hasInput: true,
    outputs: [
      { id: 'true', label: 'True' },
      { id: 'false', label: 'False' },
    ],
    fields: [
      { key: 'leftValue', label: 'Left Value Expression', type: 'text', placeholder: '{{trigger.priority}}', required: true },
      {
        key: 'operator',
        label: 'Operator',
        type: 'select',
        options: [
          { value: 'equals', label: 'Equals' },
          { value: 'not_equals', label: 'Not Equals' },
          { value: 'contains', label: 'Contains' },
          { value: 'gt', label: 'Greater Than' },
          { value: 'lt', label: 'Less Than' },
          { value: 'exists', label: 'Exists / Non-empty' },
        ],
      },
      { key: 'rightValue', label: 'Right Value', type: 'text', placeholder: 'high' },
    ],
    defaultConfig: { leftValue: '{{trigger.status}}', operator: 'exists', rightValue: '' },
  },
  {
    type: 'logic_switch',
    label: 'Switch',
    category: 'logic',
    description: 'Matches an expression against multiple named routes.',
    icon: 'Split',
    hasInput: true,
    outputs: [
      { id: 'case_a', label: 'Case A' },
      { id: 'case_b', label: 'Case B' },
      { id: 'default', label: 'Default' },
    ],
    fields: [
      { key: 'expression', label: 'Expression', type: 'text', placeholder: '{{trigger.category}}' },
      { key: 'caseA', label: 'Case A Equals', type: 'text', placeholder: 'urgent' },
      { key: 'caseB', label: 'Case B Equals', type: 'text', placeholder: 'research' },
    ],
    defaultConfig: { expression: '{{trigger.category}}', caseA: 'urgent', caseB: 'research' },
  },
  {
    type: 'logic_filter',
    label: 'Filter Items',
    category: 'logic',
    description: 'Filters an array by field condition before continuing.',
    icon: 'Filter',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'itemsPath', label: 'Array Expression', type: 'text', placeholder: '{{trigger.items}}' },
      { key: 'field', label: 'Item Field', type: 'text', placeholder: 'score' },
      {
        key: 'operator',
        label: 'Operator',
        type: 'select',
        options: [
          { value: 'exists', label: 'Exists' },
          { value: 'equals', label: 'Equals' },
          { value: 'contains', label: 'Contains' },
          { value: 'gt', label: 'Greater Than' },
          { value: 'lt', label: 'Less Than' },
        ],
      },
      { key: 'value', label: 'Comparison Value', type: 'text', placeholder: '0.5' },
    ],
    defaultConfig: { itemsPath: '{{trigger.items}}', field: 'active', operator: 'exists', value: '' },
  },
  {
    type: 'logic_merge',
    label: 'Merge',
    category: 'logic',
    description: 'Combines outputs from multiple upstream branches into one object.',
    icon: 'Merge',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'mode',
        label: 'Merge Strategy',
        type: 'select',
        options: [
          { value: 'object', label: 'Combine as Keyed Object' },
          { value: 'array', label: 'Collect into Array' },
        ],
      },
    ],
    defaultConfig: { mode: 'object' },
  },
  {
    type: 'logic_loop',
    label: 'Loop',
    category: 'logic',
    description: 'Iterates safely over an array (capped at 50 items).',
    icon: 'Repeat',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'itemsPath', label: 'Array Expression', type: 'text', placeholder: '{{trigger.items}}' },
      { key: 'maxIterations', label: 'Max Iterations', type: 'number', defaultValue: 20 },
    ],
    defaultConfig: { itemsPath: '{{trigger.items}}', maxIterations: 20 },
  },
  {
    type: 'logic_split',
    label: 'Split Batches',
    category: 'logic',
    description: 'Splits a list or text payload into structured batches.',
    icon: 'Layers',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'itemsPath', label: 'Input Expression', type: 'text', placeholder: '{{trigger.items}}' },
      { key: 'batchSize', label: 'Batch Size', type: 'number', defaultValue: 5 },
    ],
    defaultConfig: { itemsPath: '{{trigger.items}}', batchSize: 5 },
  },
  {
    type: 'logic_wait',
    label: 'Wait / Delay',
    category: 'logic',
    description: 'Pauses workflow execution briefly (capped at 10 seconds in-run).',
    icon: 'Timer',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'seconds', label: 'Delay (seconds)', type: 'number', defaultValue: 1 },
    ],
    defaultConfig: { seconds: 1 },
  },
  {
    type: 'logic_transform',
    label: 'Data Transform',
    category: 'logic',
    description: 'Maps and reshapes upstream data into a new JSON structure.',
    icon: 'SlidersHorizontal',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'template',
        label: 'Output JSON Template',
        type: 'json',
        help: 'Use {{nodeId.field}} or {{trigger.field}} or {{vars.KEY}}.',
      },
    ],
    defaultConfig: {
      template: '{\n  "processed": true,\n  "source": "{{trigger}}"\n}',
    },
  },
  {
    type: 'logic_code',
    label: 'Code Execution',
    category: 'logic',
    description: 'Runs JavaScript inside an isolated VM sandbox with strict timeout.',
    icon: 'Code2',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'code',
        label: 'JavaScript Code (return output)',
        type: 'code',
        help: 'Access `input` (previous node outputs), `trigger`, and `vars`. No network/fs access.',
      },
    ],
    defaultConfig: {
      code: '// Transform input data safely\nreturn {\n  receivedKeys: Object.keys(input || {}),\n  timestamp: new Date().toISOString(),\n  data: input\n};',
    },
  },

  // AI
  {
    type: 'ai_agent',
    label: 'AI Agent',
    category: 'ai',
    description: 'Executes a configured AI Agent with instructions and bound tools.',
    icon: 'Bot',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'agentId', label: 'Select Agent (Optional)', type: 'agent_select' },
      { key: 'prompt', label: 'Task Prompt', type: 'textarea', placeholder: 'Analyze {{trigger}} and recommend next steps.', required: true },
      { key: 'systemInstruction', label: 'System Instruction Override', type: 'textarea' },
      {
        key: 'model',
        label: 'Model',
        type: 'select',
        options: [
          { value: 'gemini-helium', label: 'Gemini Helium (Balanced)' },
          { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast)' },
        ],
      },
      { key: 'maxSteps', label: 'Max Steps', type: 'number', defaultValue: 4 },
    ],
    defaultConfig: {
      agentId: '',
      prompt: 'Analyze the following input and provide structured, actionable recommendations:\n{{trigger}}',
      systemInstruction: 'You are a precise automation agent in FlowForge AI.',
      model: 'gemini-helium',
      maxSteps: 4,
    },
  },
  {
    type: 'ai_llm_chat',
    label: 'LLM Chat',
    category: 'ai',
    description: 'Sends a prompt to the configured Gemini model via server API.',
    icon: 'MessageSquare',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'model',
        label: 'Model',
        type: 'select',
        options: [
          { value: 'gemini-helium', label: 'Gemini Helium' },
          { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite' },
        ],
      },
      { key: 'systemInstruction', label: 'System Prompt', type: 'textarea' },
      { key: 'prompt', label: 'User Prompt', type: 'textarea', required: true },
      {
        key: 'thinkingLevel',
        label: 'Reasoning Depth',
        type: 'select',
        options: [
          { value: 'minimal', label: 'Minimal (Fastest)' },
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' },
        ],
      },
    ],
    defaultConfig: {
      model: 'gemini-helium',
      systemInstruction: 'Respond clearly and concisely.',
      prompt: 'Process this input:\n{{trigger}}',
      thinkingLevel: 'low',
    },
  },
  {
    type: 'ai_prompt_template',
    label: 'Prompt Template',
    category: 'ai',
    description: 'Renders a reusable prompt string with dynamic node variables.',
    icon: 'FileText',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'template', label: 'Template Body', type: 'textarea', required: true },
    ],
    defaultConfig: { template: 'Summarize the key points from: {{trigger}}' },
  },
  {
    type: 'ai_structured',
    label: 'Structured Output',
    category: 'ai',
    description: 'Extracts schema-validated JSON output from unstructured text.',
    icon: 'Braces',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'prompt', label: 'Extraction Prompt', type: 'textarea', required: true },
      { key: 'schemaJson', label: 'JSON Schema', type: 'json', required: true },
    ],
    defaultConfig: {
      prompt: 'Extract structured fields from:\n{{trigger}}',
      schemaJson: '{\n  "type": "object",\n  "properties": {\n    "summary": { "type": "string" },\n    "priority": { "type": "string" },\n    "tags": { "type": "array", "items": { "type": "string" } }\n  },\n  "required": ["summary", "priority"]\n}',
    },
  },
  {
    type: 'ai_classifier',
    label: 'AI Classifier',
    category: 'ai',
    description: 'Classifies input into one of your defined labels with rationale.',
    icon: 'Tags',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'text', label: 'Input Text Expression', type: 'textarea', required: true },
      { key: 'labels', label: 'Allowed Labels (comma-separated)', type: 'text', placeholder: 'urgent, normal, spam' },
    ],
    defaultConfig: { text: '{{trigger}}', labels: 'urgent, normal, informational' },
  },
  {
    type: 'ai_summarizer',
    label: 'Summarizer',
    category: 'ai',
    description: 'Condenses long documents or payloads into concise bullet points.',
    icon: 'AlignLeft',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'text', label: 'Text to Summarize', type: 'textarea', required: true },
      {
        key: 'style',
        label: 'Format',
        type: 'select',
        options: [
          { value: 'bullets', label: 'Bullet Points' },
          { value: 'executive', label: 'Executive Paragraph' },
          { value: 'tldr', label: 'Single-Line TL;DR' },
        ],
      },
    ],
    defaultConfig: { text: '{{trigger}}', style: 'bullets' },
  },
  {
    type: 'ai_embedding',
    label: 'Embedding Generator',
    category: 'ai',
    description: 'Generates vector embeddings using gemini-embedding-2.',
    icon: 'Binary',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'text', label: 'Input Text Expression', type: 'textarea', required: true },
    ],
    defaultConfig: { text: '{{trigger}}' },
  },
  {
    type: 'ai_vector_search',
    label: 'Vector Search / RAG',
    category: 'ai',
    description: 'Searches your PostgreSQL knowledge base using cosine similarity.',
    icon: 'DatabaseZap',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'query', label: 'Search Query', type: 'text', placeholder: '{{trigger.question}}', required: true },
      { key: 'topK', label: 'Top K Chunks', type: 'number', defaultValue: 3 },
      { key: 'agentId', label: 'Scope to Agent (Optional)', type: 'agent_select' },
    ],
    defaultConfig: { query: '{{trigger}}', topK: 3, agentId: '' },
  },
  {
    type: 'ai_human_approval',
    label: 'Human Approval',
    category: 'ai',
    description: 'Pauses execution until you approve or reject it in Executions.',
    icon: 'ShieldCheck',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Approved' }],
    fields: [
      { key: 'title', label: 'Approval Prompt', type: 'text', placeholder: 'Approve sending outbound message?' },
      { key: 'context', label: 'Summary for Reviewer', type: 'textarea' },
    ],
    defaultConfig: {
      title: 'Review before continuing',
      context: 'Inspect upstream payload before approving this step.',
    },
  },

  // INTEGRATIONS
  {
    type: 'int_http',
    label: 'HTTP / REST Request',
    category: 'integrations',
    description: 'Makes an SSRF-protected HTTP request to an external API.',
    icon: 'Globe',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'method',
        label: 'Method',
        type: 'select',
        options: [
          { value: 'GET', label: 'GET' },
          { value: 'POST', label: 'POST' },
          { value: 'PUT', label: 'PUT' },
          { value: 'PATCH', label: 'PATCH' },
          { value: 'DELETE', label: 'DELETE' },
        ],
      },
      { key: 'url', label: 'URL', type: 'text', placeholder: 'https://api.github.com/zen', required: true },
      { key: 'headers', label: 'Headers (JSON)', type: 'json' },
      { key: 'body', label: 'Request Body (JSON)', type: 'json' },
      { key: 'credentialId', label: 'Auth Credential (Optional)', type: 'credential_select' },
    ],
    defaultConfig: {
      method: 'GET',
      url: 'https://api.github.com/zen',
      headers: '{}',
      body: '',
      credentialId: '',
    },
  },
  {
    type: 'int_mcp_tool',
    label: 'MCP Tool Call',
    category: 'integrations',
    description: 'Invokes a discovered tool on a connected MCP server.',
    icon: 'Plug',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'serverId', label: 'MCP Server', type: 'mcp_select', required: true },
      { key: 'toolName', label: 'Tool Name', type: 'text', placeholder: 'search_docs', required: true },
      { key: 'argumentsJson', label: 'Tool Arguments (JSON)', type: 'json' },
    ],
    defaultConfig: { serverId: '', toolName: '', argumentsJson: '{}' },
  },
  {
    type: 'int_app_action',
    label: 'App Action',
    category: 'integrations',
    description: 'Calls a configured webhook/REST action for Slack, Discord, Telegram, etc.',
    icon: 'Boxes',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'service',
        label: 'Service',
        type: 'select',
        options: [
          { value: 'slack', label: 'Slack (Webhook)' },
          { value: 'discord', label: 'Discord (Webhook)' },
          { value: 'telegram', label: 'Telegram (Bot API)' },
          { value: 'github', label: 'GitHub (REST API)' },
          { value: 'notion', label: 'Notion (REST API)' },
          { value: 'airtable', label: 'Airtable (REST API)' },
          { value: 'custom', label: 'Custom Webhook' },
        ],
      },
      { key: 'endpoint', label: 'Endpoint URL / Chat ID', type: 'text', placeholder: 'https://hooks.slack.com/...' },
      { key: 'message', label: 'Message / Payload', type: 'textarea' },
      { key: 'credentialId', label: 'Credential', type: 'credential_select' },
    ],
    defaultConfig: {
      service: 'slack',
      endpoint: '',
      message: 'Workflow completed: {{trigger}}',
      credentialId: '',
    },
  },
  {
    type: 'int_database',
    label: 'Workspace Store',
    category: 'integrations',
    description: 'Reads or saves structured workspace variables in PostgreSQL.',
    icon: 'Database',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      {
        key: 'operation',
        label: 'Operation',
        type: 'select',
        options: [
          { value: 'get', label: 'Get Variable' },
          { value: 'set', label: 'Save Variable' },
          { value: 'list', label: 'List Variables' },
        ],
      },
      { key: 'key', label: 'Variable Key', type: 'text', placeholder: 'LAST_SUMMARY' },
      { key: 'value', label: 'Value (for Save)', type: 'textarea' },
    ],
    defaultConfig: { operation: 'set', key: 'LAST_OUTPUT', value: '{{trigger}}' },
  },
  {
    type: 'int_file',
    label: 'File Formatter',
    category: 'integrations',
    description: 'Serializes upstream output into Markdown, CSV, or JSON payload.',
    icon: 'FileOutput',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'filename', label: 'Filename', type: 'text', placeholder: 'report.md' },
      {
        key: 'format',
        label: 'Format',
        type: 'select',
        options: [
          { value: 'markdown', label: 'Markdown' },
          { value: 'json', label: 'Pretty JSON' },
          { value: 'text', label: 'Plain Text' },
        ],
      },
      { key: 'content', label: 'Content Expression', type: 'textarea' },
    ],
    defaultConfig: { filename: 'output.md', format: 'markdown', content: '{{trigger}}' },
  },
  {
    type: 'int_notification',
    label: 'Notification',
    category: 'integrations',
    description: 'Records an execution notification visible in your FlowForge inbox.',
    icon: 'Bell',
    hasInput: true,
    outputs: [{ id: 'out', label: 'Out' }],
    fields: [
      { key: 'title', label: 'Title', type: 'text', placeholder: 'Automation Finished' },
      { key: 'message', label: 'Message', type: 'textarea', placeholder: 'Result: {{trigger}}' },
      {
        key: 'severity',
        label: 'Severity',
        type: 'select',
        options: [
          { value: 'info', label: 'Info' },
          { value: 'success', label: 'Success' },
          { value: 'warning', label: 'Warning' },
        ],
      },
    ],
    defaultConfig: {
      title: 'Workflow Update',
      message: 'Output ready: {{trigger}}',
      severity: 'info',
    },
  },
];

export const NODE_MAP = new Map<string, NodeDefinition>(
  NODE_CATALOG.map((n) => [n.type, n]),
);
