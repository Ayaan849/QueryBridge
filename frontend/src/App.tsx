import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import {
  BarChart3,
  Database,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Wrench,
  X,
} from 'lucide-react';
import { getHealth } from '@/services/api';
import type { HealthResponse } from '@/types';
import Dashboard from '@/pages/Dashboard';
import AskDatabase from '@/pages/AskDatabase';
import SchemaPage from '@/pages/SchemaPage';
import Evaluation from '@/pages/Evaluation';
import PromptEngineering from '@/pages/PromptEngineering';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/ask', label: 'Ask Database', icon: MessageSquare },
  { to: '/schema', label: 'Database Schema', icon: Database },
  { to: '/evaluation', label: 'Evaluation', icon: BarChart3 },
  { to: '/prompts', label: 'Prompt Engineering', icon: Wrench },
];

export default function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let active = true;
    getHealth()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Main Navigation">
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`
          }
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  const renderSidebarHeader = (showCloseButton: boolean) => (
    <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
          <Database className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <span className="block text-base font-bold tracking-tight text-white">
            QueryBridge
          </span>
          <span className="block text-[11px] font-medium text-slate-400">
            AI Natural Language to SQL
          </span>
        </div>
      </div>
      {showCloseButton && (
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  const renderSidebarFooter = () => (
    <div className="border-t border-slate-800 p-4">
      <div className="rounded-lg bg-slate-800/70 px-3 py-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-300">API Status</span>
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              health ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {health ? 'Connected' : 'Standby'}
          </span>
        </div>
        {health && (
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Mode</span>
            <span
              className={
                health.demo_mode
                  ? 'font-medium text-amber-300'
                  : 'font-medium text-sky-300'
              }
            >
              {health.demo_mode ? 'Demo Mode' : 'Live LLM'}
            </span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-white md:flex">
        {renderSidebarHeader(false)}
        {renderNavLinks()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col bg-slate-900 text-white shadow-xl">
            {renderSidebarHeader(true)}
            {renderNavLinks(() => setMobileMenuOpen(false))}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-gray-200 bg-white px-4 md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Database className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-base font-bold text-gray-900">QueryBridge</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        {/* Active Page View */}
        <main className="flex-1 overflow-y-auto bg-gray-50 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/ask" element={<AskDatabase />} />
              <Route path="/schema" element={<SchemaPage />} />
              <Route path="/evaluation" element={<Evaluation />} />
              <Route path="/prompts" element={<PromptEngineering />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}
