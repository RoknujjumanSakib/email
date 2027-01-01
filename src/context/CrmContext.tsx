import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  buildDefaultSettings,
  loadWorkspaceData,
  type WorkspaceBundle,
} from '../firebase/crmService';
import type {
  AuditLog,
  EmailAccount,
  EmailLog,
  FollowUp,
  Lead,
  SuppressionEntry,
  WorkspaceSettings,
} from '../types/crm';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: number;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface CrmContextValue {
  settings: WorkspaceSettings;
  leads: Lead[];
  emailAccounts: EmailAccount[];
  emailLogs: EmailLog[];
  followUps: FollowUp[];
  suppressionList: SuppressionEntry[];
  auditLogs: AuditLog[];
  loading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void;
  toasts: ToastMessage[];
  dismissToast: (id: number) => void;
}

const CrmContext = createContext<CrmContextValue | null>(null);

export function CrmProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const [data, setData] = useState<WorkspaceBundle>({
    settings: buildDefaultSettings('', '', ''),
    leads: [],
    emailAccounts: [],
    emailLogs: [],
    followUps: [],
    suppressionList: [],
    auditLogs: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'success') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await loadWorkspaceData(
        user.uid,
        user.email || '',
        user.displayName || ''
      );
      setData(bundle);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      let friendly = 'Unable to load workspace data from Firestore.';
      if (raw.includes('Quota exceeded')) {
        friendly = 'Firestore free-tier daily quota exceeded. Quota resets at midnight Pacific.';
      } else if (raw.includes('Missing or insufficient permissions')) {
        friendly = 'Access denied by Firestore security rules. Ensure your Google account email is verified.';
      }
      setLoadError(friendly);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [authReady, user, refresh]);

  const value = useMemo<CrmContextValue>(
    () => ({
      ...data,
      loading,
      loadError,
      refresh,
      notify,
      toasts,
      dismissToast,
    }),
    [data, loading, loadError, refresh, notify, toasts, dismissToast]
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const ctx = useContext(CrmContext);
  if (!ctx) throw new Error('useCrm must be used inside CrmProvider');
  return ctx;
}
