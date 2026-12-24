import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  theme: text('theme').notNull().default('light'),
  planTier: text('plan_tier').notNull().default('personal'),
  monthlyRunLimit: integer('monthly_run_limit').notNull().default(500),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workflows = pgTable('workflows', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('draft'), // draft | active | paused
  nodesJson: jsonb('nodes_json').notNull().default([]),
  edgesJson: jsonb('edges_json').notNull().default([]),
  settingsJson: jsonb('settings_json').notNull().default({}),
  tagsJson: jsonb('tags_json').notNull().default([]),
  version: integer('version').notNull().default(1),
  webhookToken: text('webhook_token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workflowVersions = pgTable('workflow_versions', {
  id: serial('id').primaryKey(),
  workflowId: integer('workflow_id')
    .references(() => workflows.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull(),
  nodesJson: jsonb('nodes_json').notNull().default([]),
  edgesJson: jsonb('edges_json').notNull().default([]),
  note: text('note').notNull().default('Saved snapshot'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agents = pgTable('agents', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  systemInstruction: text('system_instruction').notNull().default(''),
  modelProvider: text('model_provider').notNull().default('gemini'),
  modelName: text('model_name').notNull().default('gemini-helium'),
  thinkingLevel: text('thinking_level').notNull().default('medium'),
  temperature: doublePrecision('temperature').notNull().default(0.4),
  maxSteps: integer('max_steps').notNull().default(6),
  timeoutSeconds: integer('timeout_seconds').notNull().default(45),
  retryCount: integer('retry_count').notNull().default(1),
  outputFormat: text('output_format').notNull().default('text'), // text | json | markdown
  outputSchemaJson: jsonb('output_schema_json'),
  toolsJson: jsonb('tools_json').notNull().default([]),
  mcpServerIdsJson: jsonb('mcp_server_ids_json').notNull().default([]),
  memoryEnabled: boolean('memory_enabled').notNull().default(true),
  knowledgeBase: text('knowledge_base').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  agentId: integer('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
  sourceTitle: text('source_title').notNull(),
  content: text('content').notNull(),
  embeddingJson: jsonb('embedding_json').notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const credentials = pgTable('credentials', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  serviceType: text('service_type').notNull(),
  authType: text('auth_type').notNull().default('api_key'), // api_key | bearer | webhook | basic | oauth2
  encryptedData: text('encrypted_data').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  maskedPreview: text('masked_preview').notNull().default('••••'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaceVariables = pgTable(
  'workspace_variables',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    key: text('key').notNull(),
    valueText: text('value_text').notNull().default(''),
    isSecret: boolean('is_secret').notNull().default(false),
    encryptedValue: text('encrypted_value'),
    iv: text('iv'),
    authTag: text('auth_tag'),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('workspace_vars_user_key_idx').on(table.userId, table.key)],
);

export const mcpServers = pgTable('mcp_servers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  transport: text('transport').notNull().default('http_jsonrpc'), // http_jsonrpc | sse
  endpointUrl: text('endpoint_url').notNull(),
  authType: text('auth_type').notNull().default('none'), // none | bearer | api_key_header
  credentialId: integer('credential_id').references(() => credentials.id, {
    onDelete: 'set null',
  }),
  trustApproved: boolean('trust_approved').notNull().default(false),
  status: text('status').notNull().default('disconnected'), // connected | disconnected | error
  lastTestedAt: timestamp('last_tested_at'),
  lastError: text('last_error'),
  discoveredToolsJson: jsonb('discovered_tools_json').notNull().default([]),
  enabledToolsJson: jsonb('enabled_tools_json').notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mcpCallLogs = pgTable('mcp_call_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  serverId: integer('server_id')
    .references(() => mcpServers.id, { onDelete: 'cascade' })
    .notNull(),
  toolName: text('tool_name').notNull(),
  argsJson: jsonb('args_json').notNull().default({}),
  responseJson: jsonb('response_json'),
  status: text('status').notNull(), // success | error
  durationMs: integer('duration_ms').notNull().default(0),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const executions = pgTable('executions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workflowId: integer('workflow_id').references(() => workflows.id, {
    onDelete: 'set null',
  }),
  workflowName: text('workflow_name').notNull(),
  triggerType: text('trigger_type').notNull().default('manual'), // manual | webhook | schedule | api
  status: text('status').notNull().default('queued'), // queued | running | waiting_approval | succeeded | failed | cancelled
  inputJson: jsonb('input_json').notNull().default({}),
  outputJson: jsonb('output_json'),
  nodeResultsJson: jsonb('node_results_json').notNull().default({}),
  logsJson: jsonb('logs_json').notNull().default([]),
  errorMessage: text('error_message'),
  durationMs: integer('duration_ms').notNull().default(0),
  pausedNodeId: text('paused_node_id'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  authorUserId: integer('author_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  authorName: text('author_name').notNull().default('FlowForge Community'),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  tagsJson: jsonb('tags_json').notNull().default([]),
  nodesJson: jsonb('nodes_json').notNull().default([]),
  edgesJson: jsonb('edges_json').notNull().default([]),
  requiredIntegrationsJson: jsonb('required_integrations_json').notNull().default([]),
  isPublic: boolean('is_public').notNull().default(true),
  shareToken: text('share_token').notNull().unique(),
  cloneCount: integer('clone_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userIntegrations = pgTable(
  'user_integrations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    integrationId: text('integration_id').notNull(),
    status: text('status').notNull().default('configured'), // configured | connected | error
    credentialId: integer('credential_id').references(() => credentials.id, {
      onDelete: 'set null',
    }),
    configJson: jsonb('config_json').notNull().default({}),
    lastTestedAt: timestamp('last_tested_at'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_integrations_uid_int_idx').on(table.userId, table.integrationId)],
);

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull().default(''),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
