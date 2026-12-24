export interface SeedTemplate {
  title: string;
  description: string;
  category: string;
  tags: string[];
  requiredIntegrations: string[];
  shareToken: string;
  nodes: unknown[];
  edges: unknown[];
}

export const INITIAL_TEMPLATES: SeedTemplate[] = [
  {
    title: 'Research Paper Triage & Summary Pipeline',
    description: 'Accepts a paper abstract or URL note, extracts structured metadata, summarizes key contributions, and logs an inbox notification.',
    category: 'Research Automation',
    tags: ['research', 'ai', 'summary'],
    requiredIntegrations: ['Google Gemini'],
    shareToken: 'tpl-research-triage',
    nodes: [
      {
        id: 'trigger_1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_manual',
          label: 'Paper Input',
          config: {
            samplePayload: JSON.stringify(
              {
                title: 'Scaling Sparse Mixture-of-Experts Reasoning',
                abstract: 'We evaluate routing efficiency across long-context analytical benchmarks and propose adaptive token dropping that cuts latency by 34% while preserving accuracy.',
                source: 'arXiv',
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'ai_1',
        type: 'flowNode',
        position: { x: 380, y: 100 },
        data: {
          nodeType: 'ai_summarizer',
          label: 'Executive Summary',
          config: { text: '{{trigger_1}}', style: 'bullets' },
          disabled: false,
        },
      },
      {
        id: 'ai_2',
        type: 'flowNode',
        position: { x: 380, y: 270 },
        data: {
          nodeType: 'ai_structured',
          label: 'Extract Metadata',
          config: {
            prompt: 'Extract title, core method, and key metric from:\n{{trigger_1}}',
            schemaJson: JSON.stringify(
              {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  method: { type: 'string' },
                  keyMetric: { type: 'string' },
                  relevanceScore: { type: 'string' },
                },
                required: ['title', 'method', 'keyMetric'],
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'merge_1',
        type: 'flowNode',
        position: { x: 700, y: 180 },
        data: {
          nodeType: 'logic_merge',
          label: 'Merge Digest',
          config: { mode: 'object' },
          disabled: false,
        },
      },
      {
        id: 'notify_1',
        type: 'flowNode',
        position: { x: 980, y: 180 },
        data: {
          nodeType: 'int_notification',
          label: 'Save Research Note',
          config: {
            title: 'Research Summary Ready',
            message: '{{ai_1.summary}}',
            severity: 'success',
          },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'trigger_1', sourceHandle: 'out', target: 'ai_1', animated: true },
      { id: 'e2', source: 'trigger_1', sourceHandle: 'out', target: 'ai_2', animated: true },
      { id: 'e3', source: 'ai_1', sourceHandle: 'out', target: 'merge_1' },
      { id: 'e4', source: 'ai_2', sourceHandle: 'out', target: 'merge_1' },
      { id: 'e5', source: 'merge_1', sourceHandle: 'out', target: 'notify_1' },
    ],
  },
  {
    title: 'Inbound Email Classifier & Approval Router',
    description: 'Classifies incoming emails by urgency, drafts an AI reply for urgent messages, and pauses for human approval before continuing.',
    category: 'Email Automation',
    tags: ['email', 'classifier', 'approval'],
    requiredIntegrations: ['Google Gemini', 'Webhooks'],
    shareToken: 'tpl-email-approval-router',
    nodes: [
      {
        id: 'email_1',
        type: 'flowNode',
        position: { x: 60, y: 200 },
        data: {
          nodeType: 'trigger_email',
          label: 'Inbound Email',
          config: {
            samplePayload: JSON.stringify(
              {
                from: 'client@acme.example',
                subject: 'Urgent: Production webhook timeout on invoice sync',
                body: 'Our afternoon invoice webhook returned 504 twice. Can you confirm status?',
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'cls_1',
        type: 'flowNode',
        position: { x: 340, y: 200 },
        data: {
          nodeType: 'ai_classifier',
          label: 'Classify Urgency',
          config: { text: '{{email_1.subject}}\n{{email_1.body}}', labels: 'urgent, normal, newsletter' },
          disabled: false,
        },
      },
      {
        id: 'if_1',
        type: 'flowNode',
        position: { x: 620, y: 200 },
        data: {
          nodeType: 'logic_if',
          label: 'Is Urgent?',
          config: { leftValue: '{{cls_1.label}}', operator: 'equals', rightValue: 'urgent' },
          disabled: false,
        },
      },
      {
        id: 'draft_1',
        type: 'flowNode',
        position: { x: 900, y: 120 },
        data: {
          nodeType: 'ai_llm_chat',
          label: 'Draft Reply',
          config: {
            model: 'gemini-helium',
            systemInstruction: 'Draft a calm, concise, professional support reply.',
            prompt: 'Write a reply to:\n{{email_1}}',
            thinkingLevel: 'low',
          },
          disabled: false,
        },
      },
      {
        id: 'approve_1',
        type: 'flowNode',
        position: { x: 1180, y: 120 },
        data: {
          nodeType: 'ai_human_approval',
          label: 'Approve Reply',
          config: {
            title: 'Approve urgent email reply draft',
            context: '{{draft_1.text}}',
          },
          disabled: false,
        },
      },
      {
        id: 'log_normal',
        type: 'flowNode',
        position: { x: 900, y: 310 },
        data: {
          nodeType: 'int_notification',
          label: 'Log Standard Email',
          config: {
            title: 'Non-urgent email triaged',
            message: 'Classification: {{cls_1.label}}',
            severity: 'info',
          },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'email_1', sourceHandle: 'out', target: 'cls_1' },
      { id: 'e2', source: 'cls_1', sourceHandle: 'out', target: 'if_1' },
      { id: 'e3', source: 'if_1', sourceHandle: 'true', target: 'draft_1' },
      { id: 'e4', source: 'if_1', sourceHandle: 'false', target: 'log_normal' },
      { id: 'e5', source: 'draft_1', sourceHandle: 'out', target: 'approve_1' },
    ],
  },
  {
    title: 'Student Study Guide & Flashcard Generator',
    description: 'Transforms raw lecture notes into a structured study outline and concise review flashcards using Gemini.',
    category: 'Student Productivity',
    tags: ['students', 'notes', 'flashcards'],
    requiredIntegrations: ['Google Gemini'],
    shareToken: 'tpl-student-flashcards',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_manual',
          label: 'Lecture Notes',
          config: {
            samplePayload: JSON.stringify(
              {
                course: 'Operating Systems',
                notes: 'Virtual memory maps virtual addresses to physical frames via page tables. TLB caches recent translations. Thrashing occurs when working set exceeds physical RAM.',
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'a1',
        type: 'flowNode',
        position: { x: 380, y: 180 },
        data: {
          nodeType: 'ai_structured',
          label: 'Generate Flashcards',
          config: {
            prompt: 'Create 4 study flashcards (question/answer) and a 1-paragraph summary from:\n{{t1.notes}}',
            schemaJson: JSON.stringify(
              {
                type: 'object',
                properties: {
                  summary: { type: 'string' },
                  flashcards: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        question: { type: 'string' },
                        answer: { type: 'string' },
                      },
                      required: ['question', 'answer'],
                    },
                  },
                },
                required: ['summary', 'flashcards'],
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'f1',
        type: 'flowNode',
        position: { x: 700, y: 180 },
        data: {
          nodeType: 'int_file',
          label: 'Format Markdown Pack',
          config: { filename: 'study-pack.md', format: 'json', content: '{{a1.data}}' },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'a1' },
      { id: 'e2', source: 'a1', sourceHandle: 'out', target: 'f1' },
    ],
  },
  {
    title: 'GitHub PR Release Notes Builder',
    description: 'Fetches live GitHub Zen/API data or webhook PR payloads, formats changelog highlights with AI, and stores the summary.',
    category: 'Software Development',
    tags: ['github', 'devops', 'changelog'],
    requiredIntegrations: ['GitHub', 'Google Gemini'],
    shareToken: 'tpl-github-release-notes',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_app_event',
          label: 'PR Merged Event',
          config: { sourceApp: 'github', eventName: 'pull_request.closed' },
          disabled: false,
        },
      },
      {
        id: 'code_1',
        type: 'flowNode',
        position: { x: 360, y: 180 },
        data: {
          nodeType: 'logic_code',
          label: 'Normalize Commits',
          config: {
            code: 'return {\n  releaseDate: new Date().toISOString().slice(0, 10),\n  event: trigger,\n  status: "ready_for_notes"\n};',
          },
          disabled: false,
        },
      },
      {
        id: 'ai_1',
        type: 'flowNode',
        position: { x: 640, y: 180 },
        data: {
          nodeType: 'ai_llm_chat',
          label: 'Write Release Note',
          config: {
            model: 'gemini-helium',
            systemInstruction: 'Write concise developer-friendly release notes.',
            prompt: 'Draft a short release note entry for:\n{{code_1}}',
            thinkingLevel: 'low',
          },
          disabled: false,
        },
      },
      {
        id: 'db_1',
        type: 'flowNode',
        position: { x: 920, y: 180 },
        data: {
          nodeType: 'int_database',
          label: 'Store Latest Note',
          config: { operation: 'set', key: 'LATEST_RELEASE_NOTE', value: '{{ai_1.text}}' },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'code_1' },
      { id: 'e2', source: 'code_1', sourceHandle: 'out', target: 'ai_1' },
      { id: 'e3', source: 'ai_1', sourceHandle: 'out', target: 'db_1' },
    ],
  },
  {
    title: 'Multi-Agent Content & Critique Pipeline',
    description: 'Drafts content with one AI step, critiques clarity in a second AI step, and produces a polished final brief.',
    category: 'Content Creation',
    tags: ['multi-agent', 'writing', 'review'],
    requiredIntegrations: ['Google Gemini'],
    shareToken: 'tpl-multi-agent-writer',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 60, y: 180 },
        data: {
          nodeType: 'trigger_manual',
          label: 'Topic Brief',
          config: {
            samplePayload: JSON.stringify(
              { topic: 'Why deterministic DAG orchestration beats ad-hoc agent loops', audience: 'Senior Engineers' },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'a1',
        type: 'flowNode',
        position: { x: 340, y: 180 },
        data: {
          nodeType: 'ai_agent',
          label: 'Drafting Agent',
          config: {
            prompt: 'Write a crisp 150-word technical post on: {{t1.topic}} for {{t1.audience}}.',
            systemInstruction: 'You write direct, fluff-free technical prose.',
            model: 'gemini-helium',
          },
          disabled: false,
        },
      },
      {
        id: 'a2',
        type: 'flowNode',
        position: { x: 620, y: 180 },
        data: {
          nodeType: 'ai_agent',
          label: 'Editor Agent',
          config: {
            prompt: 'Tighten phrasing, remove filler words, and return the final edited post:\n{{a1.text}}',
            systemInstruction: 'You are a meticulous technical editor.',
            model: 'gemini-helium',
          },
          disabled: false,
        },
      },
      {
        id: 'n1',
        type: 'flowNode',
        position: { x: 900, y: 180 },
        data: {
          nodeType: 'int_notification',
          label: 'Notify Complete',
          config: { title: 'Edited Draft Ready', message: '{{a2.text}}', severity: 'success' },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'a1' },
      { id: 'e2', source: 'a1', sourceHandle: 'out', target: 'a2' },
      { id: 'e3', source: 'a2', sourceHandle: 'out', target: 'n1' },
    ],
  },
  {
    title: 'JSON Data Normalization & Enrichment',
    description: 'Validates incoming records in a sandboxed JS transform, filters items, and batches results cleanly.',
    category: 'Data Processing',
    tags: ['etl', 'code', 'json'],
    requiredIntegrations: ['Webhooks'],
    shareToken: 'tpl-data-normalization',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_manual',
          label: 'Raw Batch Input',
          config: {
            samplePayload: JSON.stringify(
              {
                items: [
                  { name: 'Alice ', score: 92, active: true },
                  { name: 'Bob', score: 41, active: false },
                  { name: 'Carol', score: 87, active: true },
                ],
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'c1',
        type: 'flowNode',
        position: { x: 380, y: 180 },
        data: {
          nodeType: 'logic_code',
          label: 'Clean & Normalize',
          config: {
            code: 'const items = (trigger.items || []).map(i => ({\n  name: String(i.name || "").trim(),\n  score: Number(i.score || 0),\n  active: Boolean(i.active)\n})).filter(i => i.active);\nreturn { count: items.length, items };',
          },
          disabled: false,
        },
      },
      {
        id: 's1',
        type: 'flowNode',
        position: { x: 680, y: 180 },
        data: {
          nodeType: 'logic_split',
          label: 'Batch Output',
          config: { itemsPath: '{{c1.items}}', batchSize: 2 },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'c1' },
      { id: 'e2', source: 'c1', sourceHandle: 'out', target: 's1' },
    ],
  },
  {
    title: 'Form Intake Lead Qualifier',
    description: 'Scores incoming form submissions with structured AI extraction and notifies your workspace inbox.',
    category: 'Business Productivity',
    tags: ['forms', 'sales', 'triage'],
    requiredIntegrations: ['Google Gemini', 'Webhooks'],
    shareToken: 'tpl-form-intake-qualifier',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_form',
          label: 'Intake Form',
          config: {
            formName: 'Project Inquiry',
            samplePayload: JSON.stringify(
              { name: 'Priya Nair', email: 'priya@studio.example', message: 'Looking to automate weekly client status updates from Jira and Slack.' },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'a1',
        type: 'flowNode',
        position: { x: 380, y: 180 },
        data: {
          nodeType: 'ai_structured',
          label: 'Qualify Request',
          config: {
            prompt: 'Analyze this inquiry and return intent, priority (high/medium/low), and recommended next step:\n{{t1}}',
            schemaJson: JSON.stringify(
              {
                type: 'object',
                properties: {
                  intent: { type: 'string' },
                  priority: { type: 'string' },
                  nextStep: { type: 'string' },
                },
                required: ['intent', 'priority', 'nextStep'],
              },
              null,
              2,
            ),
          },
          disabled: false,
        },
      },
      {
        id: 'n1',
        type: 'flowNode',
        position: { x: 680, y: 180 },
        data: {
          nodeType: 'int_notification',
          label: 'Alert Inbox',
          config: { title: 'New Qualified Lead', message: '{{a1.data.intent}} ({{a1.data.priority}})', severity: 'info' },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'a1' },
      { id: 'e2', source: 'a1', sourceHandle: 'out', target: 'n1' },
    ],
  },
  {
    title: 'RAG Knowledge Assistant Workflow',
    description: 'Retrieves relevant context from your workspace knowledge base using vector similarity before answering user questions.',
    category: 'AI Assistants',
    tags: ['rag', 'embeddings', 'assistant'],
    requiredIntegrations: ['Google Gemini', 'PostgreSQL'],
    shareToken: 'tpl-rag-knowledge-assistant',
    nodes: [
      {
        id: 't1',
        type: 'flowNode',
        position: { x: 80, y: 180 },
        data: {
          nodeType: 'trigger_manual',
          label: 'User Question',
          config: { samplePayload: JSON.stringify({ question: 'How does retry handling work?' }, null, 2) },
          disabled: false,
        },
      },
      {
        id: 'r1',
        type: 'flowNode',
        position: { x: 380, y: 180 },
        data: {
          nodeType: 'ai_vector_search',
          label: 'Retrieve Context',
          config: { query: '{{t1.question}}', topK: 3 },
          disabled: false,
        },
      },
      {
        id: 'a1',
        type: 'flowNode',
        position: { x: 680, y: 180 },
        data: {
          nodeType: 'ai_llm_chat',
          label: 'Answer with Context',
          config: {
            model: 'gemini-helium',
            systemInstruction: 'Answer using the retrieved knowledge base context. State clearly if context is missing.',
            prompt: 'Question: {{t1.question}}\n\nContext: {{r1.matches}}',
            thinkingLevel: 'low',
          },
          disabled: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 't1', sourceHandle: 'out', target: 'r1' },
      { id: 'e2', source: 'r1', sourceHandle: 'out', target: 'a1' },
    ],
  },
];

export const TEMPLATE_CATEGORIES = Array.from(
  new Set(INITIAL_TEMPLATES.map((t) => t.category)),
);
