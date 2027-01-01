import { useMemo, useState, type FormEvent } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import { addSuppressionEntry } from '../firebase/crmService';
import { SUPPRESSION_REASONS, type SuppressionReason } from '../types/crm';
import { downloadTextFile } from '../utils/csvAndPdf';
import { formatDateShort, getTodayDateStr, serializeCsv } from '../utils/crmLogic';
import { suppressionFormSchema } from '../utils/validation';
import { Modal } from './Modal';

export function SuppressionView() {
  const { user } = useAuth();
  const { suppressionList, leads, followUps, refresh, notify } = useCrm();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState<SuppressionReason>('Unsubscribed');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppressionList;
    return suppressionList.filter(
      (s) =>
        s.emailLower.includes(q) ||
        s.reason.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q)
    );
  }, [suppressionList, search]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    const parsed = suppressionFormSchema.safeParse({ email, reason, notes });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      await addSuppressionEntry(
        user.uid,
        user.email || '',
        parsed.data.email,
        parsed.data.reason as SuppressionReason,
        parsed.data.notes,
        leads,
        followUps
      );
      notify(`Permanently suppressed ${parsed.data.email}. Scheduled follow-ups cancelled.`);
      setModalOpen(false);
      setEmail('');
      setNotes('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add suppression record.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const csv = serializeCsv(
      ['email', 'reason', 'suppressedDate', 'leadId', 'notes'],
      suppressionList.map((s) => ({
        email: s.email,
        reason: s.reason,
        suppressedDate: s.suppressedDate,
        leadId: s.leadId,
        notes: s.notes,
      }))
    );
    downloadTextFile(
      `code-nexts-suppression-list-${getTodayDateStr()}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    notify(`Exported ${suppressionList.length} suppression record(s).`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Suppression list</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Permanent, immutable blocklist. Suppressed contacts cannot be scheduled for outreach or reverted from the client.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Suppress email</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search suppressed email or reason..."
            aria-label="Search suppression list"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">
            {suppressionList.length === 0
              ? 'No contacts are on the permanent suppression list.'
              : 'No suppression records match your search.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Email address</th>
                  <th className="text-left font-medium px-4 py-3">Reason</th>
                  <th className="text-left font-medium px-4 py-3">Date added</th>
                  <th className="text-left font-medium px-5 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-900">
                      {entry.emailLower}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-red-700">
                      {entry.reason}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateShort(entry.suppressedDate)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {entry.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add permanent suppression entry"
        subtitle="Entries cannot be deleted or edited after saving. Matching follow-ups will be cancelled automatically."
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          <label className="block text-xs font-medium text-slate-700">
            Email address *
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Reason
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as SuppressionReason)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
            >
              {SUPPRESSION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Notes
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reference email date or objection details..."
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-medium hover:bg-red-800 disabled:opacity-60"
            >
              {saving ? 'Suppressing...' : 'Add to suppression list'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
