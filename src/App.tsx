import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LayoutDashboard,
  GitBranch,
  Bot,
  Activity,
  Blocks,
  Plug,
  LayoutTemplate,
  KeyRound,
  Braces,
  BookOpen,
  Settings,
  Search,
  Bell,
  Plus,
  Sun,
  Moon,
  LogOut,
  Wand2,
  Menu,
  X,
} from 'lucide-react';
import { auth, logOut } from './lib/firebase';
import { apiRequest } from './api/client';
import { AuthLanding } from './components/AuthLanding';
import { WorkflowGeneratorModal } from './components/WorkflowGeneratorModal';
import { OverviewPage } from './features/overview/OverviewPage';
import { WorkflowsPage } from './features/workflows/WorkflowsPage';
import { WorkflowEditor } from './features/workflows/WorkflowEditor';
import { AgentsPage } from './features/agents/AgentsPage';
import { ExecutionsPage } from './features/executions/ExecutionsPage';
import { McpHubPage } from './features/mcp/McpHubPage';
import { IntegrationsPage } from './features/integrations/IntegrationsPage';
import { TemplatesPage } from './features/templates/TemplatesPage';
import {
  CredentialsPage,
  DocsPage,
  SettingsPage,
  VariablesPage,
} from './features/vault/VaultPages';
import type { NavSection, NotificationItem, UserProfile, WorkflowRecord } from './types/app';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'workflows', label: 'Workflows', icon: GitBranch },
  { id: 'agents', label: 'AI Agents', icon: Bot },
  { id: 'executions', label: 'Executions', icon: Activity },
  { id: 'integrations', label: 'Integrations', icon: Blocks },
  { id: 'mcp', label: 'MCP Servers', icon: Plug },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'credentials', label: 'Credentials', icon: KeyRound },
  { id: 'variables', label: 'Variables', icon: Braces },
  { id: 'docs', label: 'Documentation', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return localStorage.getItem('flowforge-theme') === 'dark' ? 'dark' : 'light';
  });

  const [section, setSection] = useState<NavSection>('overview');
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowRecord | null>(null);
  const [initialExecId, setInitialExecId] = useState<number | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [showGenerator, setShowGenerator] = useState(false);
  const [showCommand, setShowCommand] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('flowforge-theme', theme);
  }, [theme]);

  // Listen to Firebase auth state and hydrate isolated PostgreSQL workspace profile
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setProfile(null);
        setActiveWorkflow(null);
        setAuthReady(true);
        return;
      }
      try {
        setAuthError(null);
        const res = await apiRequest<{ user: UserProfile }>('/api/me');
        setProfile(res.user);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to initialize workspace.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Command palette keyboard shortcut (Cmd/Ctrl+K)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommand((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setShowCommand(false);
        setShowCreateMenu(false);
        setShowNotifications(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const loadNotifications = async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // silent
    }
  };

  const openWorkflowById = async (id: number) => {
    const res = await apiRequest<{ workflow: WorkflowRecord }>(`/api/workflows/${id}`);
    setActiveWorkflow(res.workflow);
    setSection('workflows');
  };

  const handleGlobalNewWorkflow = async () => {
    setShowCreateMenu(false);
    const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
      method: 'POST',
      body: {
        name: 'Untitled Workflow',
        description: '',
        status: 'draft',
        nodesJson: [
          {
            id: 'trigger_1',
            type: 'flowNode',
            position: { x: 100, y: 180 },
            data: {
              nodeType: 'trigger_manual',
              label: 'Manual Trigger',
              config: { samplePayload: '{}' },
              disabled: false,
            },
          },
        ],
        edgesJson: [],
      },
    });
    setActiveWorkflow(res.workflow);
    setSection('workflows');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-400 text-sm">
        Loading FlowForge AI...
      </div>
    );
  }

  if (!profile) {
    return <AuthLanding theme={theme} onToggleTheme={toggleTheme} />;
  }

  // Full-screen Visual Workflow Builder Mode
  if (activeWorkflow) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <WorkflowEditor
          workflow={activeWorkflow}
          theme={theme}
          onBack={() => {
            setActiveWorkflow(null);
            setRefreshSignal((s) => s + 1);
          }}
          onUpdated={(wf) => setActiveWorkflow(wf)}
          onOpenExecution={(execId) => {
            setActiveWorkflow(null);
            setInitialExecId(execId);
            setSection('executions');
          }}
        />
      </div>
    );
  }

  const commandResults = NAV_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(commandQuery.trim().toLowerCase()),
  );

  return (
    <div className="min-h-screen h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[240px] flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shrink-0">
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white cursor-pointer"
          >
            FlowForge AI
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-900 dark:text-white truncate">{profile.displayName || profile.email}</div>
            <div className="text-[11px] text-slate-500 truncate">{profile.email}</div>
          </div>
          <button
            type="button"
            onClick={() => logOut()}
            title="Sign out"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[250px] bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-display font-bold text-base">FlowForge AI</span>
              <button type="button" onClick={() => setMobileNavOpen(false)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm cursor-pointer ${
                      section === item.id
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 font-medium'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" /> {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="flex-1 bg-slate-950/40" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Workspace Header */}
        <header className="h-14 px-4 md:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setMobileNavOpen(true)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowCommand(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 hover:border-slate-300 cursor-pointer min-w-[200px]"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="flex-1 text-left">Jump to...</span>
              <span className="font-mono text-[10px] text-slate-400">⌘K</span>
            </button>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowCreateMenu(false);
                  loadNotifications();
                }}
                aria-label="Notifications"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">Recent Activity</div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">No recent notifications.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            setInitialExecId(n.id);
                            setSection('executions');
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 cursor-pointer"
                        >
                          <div className={`text-xs font-medium ${n.type === 'error' ? 'text-red-600' : n.type === 'approval' ? 'text-amber-600' : 'text-slate-900 dark:text-white'}`}>
                            {n.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{n.detail}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowCreateMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Create
              </button>
              {showCreateMenu && (
                <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl z-40 p-1.5 text-xs">
                  <button type="button" onClick={handleGlobalNewWorkflow} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left">
                    <GitBranch className="w-3.5 h-3.5 text-blue-600" /> Blank Workflow
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setShowGenerator(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-blue-600" /> Generate with AI
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setSection('agents');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
                  >
                    <Bot className="w-3.5 h-3.5 text-emerald-600" /> New AI Agent
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setSection('mcp');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-left"
                  >
                    <Plug className="w-3.5 h-3.5 text-amber-600" /> Add MCP Server
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {authError && (
          <div className="mx-6 mt-4 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
            {authError}
          </div>
        )}

        {/* Active Section Viewport */}
        <main className="flex-1 overflow-y-auto">
          {section === 'overview' && (
            <OverviewPage
              onNavigate={setSection}
              onOpenGenerator={() => setShowGenerator(true)}
              onOpenWorkflowById={openWorkflowById}
              onOpenExecution={(id) => {
                setInitialExecId(id);
                setSection('executions');
              }}
              onWorkflowCreated={(wf) => setActiveWorkflow(wf)}
            />
          )}
          {section === 'workflows' && (
            <WorkflowsPage
              onOpenWorkflow={(wf) => setActiveWorkflow(wf)}
              onOpenGenerator={() => setShowGenerator(true)}
              onOpenExecution={(id) => {
                setInitialExecId(id);
                setSection('executions');
              }}
              refreshSignal={refreshSignal}
            />
          )}
          {section === 'agents' && <AgentsPage />}
          {section === 'executions' && (
            <ExecutionsPage
              initialExecutionId={initialExecId}
              onClearInitial={() => setInitialExecId(null)}
            />
          )}
          {section === 'integrations' && (
            <IntegrationsPage onWorkflowCreated={(wf) => setActiveWorkflow(wf)} />
          )}
          {section === 'mcp' && <McpHubPage />}
          {section === 'templates' && (
            <TemplatesPage onCloned={(wf) => setActiveWorkflow(wf)} />
          )}
          {section === 'credentials' && <CredentialsPage />}
          {section === 'variables' && <VariablesPage />}
          {section === 'docs' && <DocsPage />}
          {section === 'settings' && (
            <SettingsPage
              profile={profile}
              theme={theme}
              onToggleTheme={toggleTheme}
              onProfileUpdated={(u) => setProfile(u)}
            />
          )}
        </main>
      </div>

      {/* AI Workflow Generator Modal */}
      <WorkflowGeneratorModal
        open={showGenerator}
        onClose={() => setShowGenerator(false)}
        onCreated={(wf) => setActiveWorkflow(wf)}
      />

      {/* Command Palette */}
      {showCommand && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-start justify-center pt-24 p-4"
          onClick={() => setShowCommand(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Navigate workspace..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
            </div>
            <div className="p-2 max-h-72 overflow-y-auto space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setShowCommand(false);
                  setShowGenerator(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-600 cursor-pointer"
              >
                <Wand2 className="w-4 h-4" /> Generate Workflow with AI
              </button>
              {commandResults.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setShowCommand(false);
                      setCommandQuery('');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Icon className="w-4 h-4" /> {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
