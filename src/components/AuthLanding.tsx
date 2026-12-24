import { useState } from 'react';
import { ArrowRight, GitBranch, Bot, Plug, Shield, Sun, Moon } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

interface AuthLandingProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function AuthLanding({ theme, onToggleTheme }: AuthLandingProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete sign-in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="h-16 px-6 md:px-10 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center justify-between gap-8">
        <div className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          FlowForge AI
        </div>
        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Builder
          </a>
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            AI Agents
          </a>
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            MCP Hub
          </a>
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Integrations
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Open Workspace'}
          </button>
        </div>
      </header>

      {/* Main split hero */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 md:px-10 py-14 md:py-20 flex flex-col justify-center gap-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center gap-6">
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
              Personal automation workspace · PostgreSQL isolated
            </p>
            <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.1]">
              Build agents. Connect anything. Automate everything.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Design node-based workflows on a fast visual canvas, run multi-step AI agents with Gemini, connect external MCP tool servers, and inspect every execution in your own isolated workspace.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Connecting...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every user receives an independent workspace, encrypted credential vault, and private execution history.
            </p>
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 aspect-[4/3] lg:aspect-auto lg:min-h-[380px] relative">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/flowforge_auth_visual_1798092969727.jpg"
                  alt="Connected translucent geometric workflow nodes linked by cobalt optical lines"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-blue-50 dark:from-slate-900 dark:to-slate-800 p-8 text-center">
                  <GitBranch className="w-10 h-10 text-blue-600 dark:text-blue-400 mb-3" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Visual Workflow Orchestration</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-width 4-column capabilities strip */}
        <section id="capabilities" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <GitBranch className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Visual Workflow Editor</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              30 typed nodes across Triggers, Logic, AI, and Integrations with DAG validation, versioning, and live output inspection.
            </p>
          </div>
          <div className="space-y-2">
            <Bot className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">AI Agent Studio</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Configure Gemini-powered agents with instructions, bounded step limits, RAG knowledge chunks, and a live testing playground.
            </p>
          </div>
          <div className="space-y-2">
            <Plug className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">MCP Tool Hub</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Register external HTTP/SSE MCP servers, discover tool schemas dynamically, approve trust, and invoke tools safely.
            </p>
          </div>
          <div className="space-y-2">
            <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Encrypted Vault & Isolation</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              AES-256-GCM secrets at rest, SSRF-protected HTTP nodes, sandboxed JS execution, and strict per-user database isolation.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
