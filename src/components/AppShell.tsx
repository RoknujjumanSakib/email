import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  CalendarDays,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  RefreshCw,
  Settings,
  ShieldBan,
  Users,
  Inbox,
  X,
} from 'lucide-react';
import type { CrmRoute } from '../types/crm';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';

interface NavItem {
  id: CrmRoute;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Workspace' | 'Outreach' | 'Governance';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'leads', label: 'Leads', icon: Users, group: 'Workspace' },
  { id: 'follow-ups', label: 'Follow-ups', icon: Clock, group: 'Outreach' },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays, group: 'Outreach' },
  { id: 'email-history', label: 'Email History', icon: Mail, group: 'Outreach' },
  { id: 'mailboxes', label: 'Mailboxes', icon: Inbox, group: 'Outreach' },
  { id: 'suppression', label: 'Suppression List', icon: ShieldBan, group: 'Governance' },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3, group: 'Governance' },
  { id: 'audit-log', label: 'Audit Log', icon: History, group: 'Governance' },
  { id: 'settings', label: 'Settings & Backup', icon: Settings, group: 'Governance' },
];

const ROUTE_TITLES: Record<CrmRoute, string> = {
  dashboard: 'Dashboard',
  leads: 'Lead Management',
  'follow-ups': 'Follow-up Management',
  calendar: 'Follow-up Calendar',
  'email-history': 'Email Activity History',
  mailboxes: 'Mailbox Tracking',
  suppression: 'Suppression List',
  analytics: 'Analytics & Reports',
  'audit-log': 'Audit Log',
  settings: 'Settings & Backup',
};

interface AppShellProps {
  activeRoute: CrmRoute;
  onNavigate: (route: CrmRoute) => void;
  children: ReactNode;
}

export function AppShell({ activeRoute, onNavigate, children }: AppShellProps) {
  const { user, signOutUser } = useAuth();
  const { refresh, loading } = useCrm();
  const [mobileOpen, setMobileOpen] = useState(false);

  const groups: Array<'Workspace' | 'Outreach' | 'Governance'> = [
    'Workspace',
    'Outreach',
    'Governance',
  ];

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-[#0F2547] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
            CN
          </span>
          <span className="font-display text-[15px] font-semibold text-[#0F2547] tracking-tight whitespace-nowrap">
            Code Nexts CRM
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group}>
            <p className="px-3 mb-2 text-[11px] font-medium tracking-wide text-slate-500">
              {group}
            </p>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F2547] text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 shrink-0 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-900 truncate">
            {user?.displayName || 'Authorized User'}
          </p>
          <p className="text-[11px] text-slate-500 truncate">{user?.email || ''}</p>
        </div>
        <button
          type="button"
          onClick={() => void signOutUser()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[268px] max-w-[85vw] bg-white h-full border-r border-slate-200 shadow-xl">
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                Code Nexts
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-base sm:text-[17px] font-semibold text-[#0F2547] tracking-tight truncate">
                {ROUTE_TITLES[activeRoute]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              aria-label="Refresh data"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
