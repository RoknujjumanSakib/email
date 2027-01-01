import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { toMillis } from '../firebase/crmService';
import { downloadTextFile } from '../utils/csvAndPdf';
import { getTodayDateStr, serializeCsv } from '../utils/crmLogic';

function formatTimestamp(ts: unknown): string {
  const ms = toMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AuditLogView() {
  const { auditLogs, notify } = useCrm();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (entityFilter !== 'ALL' && entry.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, entityFilter]);

  const handleExport = () => {
    const csv = serializeCsv(
      ['timestamp', 'entityType', 'action', 'actorEmail', 'summary'],
      filtered.map((e) => ({
        timestamp: formatTimestamp(e.createdAt),
        entityType: e.entityType,
        action: e.action,
        actorEmail: e.actorEmail,
        summary: e.summary,
      }))
    );
    downloadTextFile(
      `code-nexts-audit-log-${getTodayDateStr()}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    notify(`Exported ${filtered.length} audit entry/entries.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Audit log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only history of lead, consent, email, follow-up, suppression, and backup actions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit action, summary, or actor email..."
            aria-label="Search audit log"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          aria-label="Filter by entity type"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All record types</option>
          <option value="Lead">Lead</option>
          <option value="EmailAccount">EmailAccount</option>
          <option value="EmailLog">EmailLog</option>
          <option value="FollowUp">FollowUp</option>
          <option value="Suppression">Suppression</option>
          <option value="Settings">Settings</option>
          <option value="Backup">Backup</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-slate-500">
            No audit log entries match your view.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Timestamp</th>
                  <th className="text-left font-medium px-4 py-3">Entity</th>
                  <th className="text-left font-medium px-4 py-3">Action</th>
                  <th className="text-left font-medium px-4 py-3">Actor</th>
                  <th className="text-left font-medium px-5 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-5 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatTimestamp(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#0F2547] whitespace-nowrap">
                      {entry.entityType}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 whitespace-nowrap">
                      {entry.actorEmail}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-800">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
