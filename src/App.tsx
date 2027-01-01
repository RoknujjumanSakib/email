import { useState } from 'react';
import { AppShell } from './components/AppShell';
import { AnalyticsView } from './components/AnalyticsView';
import { AuditLogView } from './components/AuditLogView';
import { AuthGate } from './components/AuthGate';
import { CalendarView } from './components/CalendarView';
import { DashboardView } from './components/DashboardView';
import { EmailHistoryView } from './components/EmailHistoryView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FollowUpsView } from './components/FollowUpsView';
import { LeadsView } from './components/LeadsView';
import { MailboxesView } from './components/MailboxesView';
import { SettingsView } from './components/SettingsView';
import { SuppressionView } from './components/SuppressionView';
import { ToastContainer } from './components/ToastContainer';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CrmProvider, useCrm } from './context/CrmContext';
import type { CrmRoute } from './types/crm';

function WorkspaceApp() {
  const { user, authReady } = useAuth();
  const { loadError, refresh } = useCrm();
  const [activeRoute, setActiveRoute] = useState<CrmRoute>('dashboard');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading Code Nexts CRM...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const renderRoute = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveRoute} />;
      case 'leads':
        return <LeadsView />;
      case 'follow-ups':
        return <FollowUpsView />;
      case 'calendar':
        return <CalendarView />;
      case 'email-history':
        return <EmailHistoryView />;
      case 'mailboxes':
        return <MailboxesView />;
      case 'suppression':
        return <SuppressionView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'audit-log':
        return <AuditLogView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={setActiveRoute} />;
    }
  };

  return (
    <AppShell activeRoute={activeRoute} onNavigate={setActiveRoute}>
      {loadError && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-red-900">{loadError}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium hover:bg-red-800 whitespace-nowrap self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}
      {renderRoute()}
      <ToastContainer />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CrmProvider>
          <WorkspaceApp />
        </CrmProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
