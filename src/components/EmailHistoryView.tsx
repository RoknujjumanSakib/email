import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Plus, Search, Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import { recordEmailLog, updateEmailLogStatus } from '../firebase/crmService';
import {
  MESSAGE_TYPES,
  REPLY_STATUSES,
  type EmailLog,
  type EmailMessageType,
  type EmailReplyStatus,
} from '../types/crm';
import {
  buildCompliantFooter,
  evaluateLeadOutreachEligibility,
  formatDateShort,
} from '../utils/crmLogic';
import { emailLogFormSchema } from '../utils/validation';
import { Modal } from './Modal';

function nowLocalDateTimeInput(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function EmailHistoryView() {
  const { user } = useAuth();
  const {
    leads,
    emailAccounts,
    emailLogs,
    followUps,
    suppressionList,
    settings,
    refresh,
    notify,
  } = useCrm();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterOutcome, setFilterOutcome] = useState<string>('ALL');

  const [logOpen, setLogOpen] = useState(false);
  const [form, setForm] = useState({
    leadId: '',
    accountId: '',
    subject: '',
    sentAt: nowLocalDateTimeInput(),
    messageType: 'Initial' as EmailMessageType,
    gmailThreadId: '',
    manualSendConfirmed: false,
    replyStatus: 'Awaiting Reply' as EmailReplyStatus,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [editingLog, setEditingLog] = useState<EmailLog | null>(null);
  const [editOutcome, setEditOutcome] = useState<EmailReplyStatus>('Awaiting Reply');
  const [editThreadId, setEditThreadId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [updatingLog, setUpdatingLog] = useState(false);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === form.leadId),
    [leads, form.leadId]
  );

  const leadEligibility = useMemo(() => {
    if (!selectedLead) return null;
    if (form.messageType === 'Reply') return { eligible: true, reasons: [] };
    const scheduledCount = followUps.filter(
      (f) => f.leadId === selectedLead.id && f.status === 'Scheduled'
    ).length;
    return evaluateLeadOutreachEligibility(
      selectedLead,
      suppressionList,
      emailLogs,
      scheduledCount,
      settings.maxFollowUps,
      form.messageType === 'Follow-up'
    );
  }, [selectedLead, form.messageType, suppressionList, emailLogs, followUps, settings.maxFollowUps]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return emailLogs.filter((log) => {
      if (filterType !== 'ALL' && log.messageType !== filterType) return false;
      if (filterOutcome !== 'ALL' && log.replyStatus !== filterOutcome) return false;
      if (!q) return true;
      return (
        log.subject.toLowerCase().includes(q) ||
        log.leadName.toLowerCase().includes(q) ||
        log.leadEmail.toLowerCase().includes(q) ||
        log.accountEmail.toLowerCase().includes(q) ||
        log.gmailThreadId.toLowerCase().includes(q)
      );
    });
  }, [emailLogs, search, filterType, filterOutcome]);

  const openLogModal = () => {
    setForm({
      leadId: leads[0]?.id || '',
      accountId: emailAccounts.find((a) => a.status === 'Active')?.id || emailAccounts[0]?.id || '',
      subject: '',
      sentAt: nowLocalDateTimeInput(),
      messageType: 'Initial',
      gmailThreadId: '',
      manualSendConfirmed: false,
      replyStatus: 'Awaiting Reply',
      notes: '',
    });
    setErrors({});
    setLogOpen(true);
  };

  const handleCopyFooter = async () => {
    try {
      await navigator.clipboard.writeText(buildCompliantFooter(settings));
      notify('Copied compliant sender identity & unsubscribe footer.');
    } catch {
      notify('Unable to access clipboard. Copy footer from Settings & Backup.', 'info');
    }
  };

  const handleRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrors({});

    const parsed = emailLogFormSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        const key = String(iss.path[0] || 'general');
        if (!next[key]) next[key] = iss.message;
      });
      setErrors(next);
      return;
    }

    const lead = leads.find((l) => l.id === parsed.data.leadId);
    const account = emailAccounts.find((a) => a.id === parsed.data.accountId);
    if (!lead || !account) {
      setErrors({ general: 'Select both a valid lead and a registered mailbox.' });
      return;
    }

    if (parsed.data.messageType !== 'Reply' && leadEligibility && !leadEligibility.eligible) {
      setErrors({
        leadId: `Outreach blocked by compliance rules: ${leadEligibility.reasons.join(' ')}`,
      });
      return;
    }

    setSaving(true);
    try {
      await recordEmailLog(
        user.uid,
        user.email || '',
        lead,
        account,
        {
          subject: parsed.data.subject,
          sentAt: parsed.data.sentAt,
          messageType: parsed.data.messageType as EmailMessageType,
          gmailThreadId: parsed.data.gmailThreadId,
          manualSendConfirmed: parsed.data.manualSendConfirmed,
          replyStatus: parsed.data.replyStatus as EmailReplyStatus,
          notes: parsed.data.notes,
        },
        followUps
      );
      notify(
        parsed.data.messageType === 'Reply' || parsed.data.replyStatus === 'Replied'
          ? 'Reply recorded. Any scheduled follow-ups for this contact were cancelled.'
          : parsed.data.replyStatus === 'Unsubscribed' || parsed.data.replyStatus === 'Bounced'
            ? `Recorded as ${parsed.data.replyStatus}. Contact added to permanent suppression list.`
            : 'Email activity logged.'
      );
      setLogOpen(false);
      await refresh();
    } catch (err) {
      setErrors({ general: err instanceof Error ? err.message : 'Unable to save email activity.' });
    } finally {
      setSaving(false);
    }
  };

  const openEditOutcome = (log: EmailLog) => {
    setEditingLog(log);
    setEditOutcome(log.replyStatus);
    setEditThreadId(log.gmailThreadId);
    setEditNotes(log.notes);
  };

  const handleUpdateOutcome = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !editingLog) return;
    setUpdatingLog(true);
    try {
      const lead = leads.find((l) => l.id === editingLog.leadId);
      await updateEmailLogStatus(
        user.uid,
        user.email || '',
        editingLog,
        editOutcome,
        editThreadId,
        editNotes,
        lead,
        followUps
      );
      notify('Updated email outcome and synchronized follow-ups.');
      setEditingLog(null);
      await refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update outcome.', 'error');
    } finally {
      setUpdatingLog(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Email history</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manually confirmed send records and replies. Open-rate tracking pixels are never used.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyFooter()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy compliant footer</span>
          </button>
          <button
            type="button"
            onClick={openLogModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log email</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subject, recipient, mailbox, or Gmail thread ID..."
            aria-label="Search email history"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          aria-label="Filter by message type"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All types</option>
          {MESSAGE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={filterOutcome}
          onChange={(e) => setFilterOutcome(e.target.value)}
          aria-label="Filter by outcome"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All outcomes</option>
          {REPLY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-800">No email records logged</p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Emails are only recorded here after you confirm sending them or log a received reply.
            </p>
            <button
              type="button"
              onClick={openLogModal}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E]"
            >
              Log first email activity
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Date & time</th>
                  <th className="text-left font-medium px-4 py-3">Lead</th>
                  <th className="text-left font-medium px-4 py-3">Subject & thread</th>
                  <th className="text-left font-medium px-4 py-3">Mailbox</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">Outcome</th>
                  <th className="text-right font-medium px-5 py-3">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
                      <p>{formatDateShort(log.sentDate)}</p>
                      <p className="text-slate-400">{log.sentAt.slice(11, 16) || '—'}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-medium text-slate-900">{log.leadName}</p>
                      <p className="font-mono text-xs text-slate-500">{log.leadEmail}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top max-w-[260px]">
                      <p className="text-slate-900 font-medium truncate">{log.subject}</p>
                      <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                        {log.gmailThreadId ? `Thread: ${log.gmailThreadId}` : 'No thread ID'}
                        {log.manualSendConfirmed ? ' · Confirmed' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 align-top">
                      {log.accountEmail}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap align-top">
                      {log.messageType}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap align-top">
                      <span
                        className={
                          log.replyStatus === 'Replied'
                            ? 'text-emerald-700'
                            : log.replyStatus === 'Bounced' || log.replyStatus === 'Unsubscribed'
                              ? 'text-red-700'
                              : 'text-slate-700'
                        }
                      >
                        {log.replyStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right align-top">
                      <button
                        type="button"
                        onClick={() => openEditOutcome(log)}
                        aria-label={`Update outcome for ${log.subject}`}
                        className="p-1.5 text-slate-500 hover:text-[#0F2547] hover:bg-slate-100 rounded-md"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log Email Modal */}
      <Modal
        open={logOpen}
        onClose={() => setLogOpen(false)}
        title="Log email activity"
        subtitle="Record an email only after manually confirming it was sent or received."
        maxWidth="xl"
      >
        {leads.length === 0 || emailAccounts.length === 0 ? (
          <div className="py-4 text-sm text-slate-600 space-y-2">
            <p>
              Before logging email activity, make sure you have at least one{' '}
              <span className="font-medium text-slate-900">lead</span> and one registered{' '}
              <span className="font-medium text-slate-900">mailbox</span>.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleRecord(e)} className="space-y-4">
            {errors.general && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {errors.general}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Lead *
                <select
                  value={form.leadId}
                  onChange={(e) => setForm({ ...form, leadId: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  <option value="">Select lead...</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.contactName} — {l.businessName} ({l.consentStatus})
                    </option>
                  ))}
                </select>
                {errors.leadId && <span className="text-red-600 text-[11px] block mt-1">{errors.leadId}</span>}
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Email account used *
                <select
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  <option value="">Select mailbox...</option>
                  {emailAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.displayName} ({a.emailAddress})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {leadEligibility && !leadEligibility.eligible && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Outreach restricted for this contact:</p>
                <ul className="list-disc pl-4">
                  {leadEligibility.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            <label className="block text-xs font-medium text-slate-700">
              Email subject *
              <input
                type="text"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.subject && <span className="text-red-600 text-[11px] block mt-1">{errors.subject}</span>}
            </label>

            <div className="grid sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Message type
                <select
                  value={form.messageType}
                  onChange={(e) => {
                    const nextType = e.target.value as EmailMessageType;
                    setForm({
                      ...form,
                      messageType: nextType,
                      replyStatus: nextType === 'Reply' ? 'Replied' : form.replyStatus,
                    });
                  }}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  {MESSAGE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Sent date & time *
                <input
                  type="datetime-local"
                  value={form.sentAt}
                  onChange={(e) => setForm({ ...form, sentAt: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Reply / outcome status
                <select
                  value={form.replyStatus}
                  onChange={(e) =>
                    setForm({ ...form, replyStatus: e.target.value as EmailReplyStatus })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  {REPLY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Gmail conversation / thread ID (optional)
              <input
                type="text"
                placeholder="e.g., 1945a8b2c0d3f12e"
                value={form.gmailThreadId}
                onChange={(e) => setForm({ ...form, gmailThreadId: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono text-slate-900"
              />
            </label>

            {form.messageType !== 'Reply' && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.manualSendConfirmed}
                    onChange={(e) => setForm({ ...form, manualSendConfirmed: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    I explicitly confirm this email was manually sent from the selected mailbox and included sender identity, contact details, and clear unsubscribe instructions.
                  </span>
                </label>
                {errors.manualSendConfirmed && (
                  <span className="text-red-600 text-[11px] block mt-1.5">{errors.manualSendConfirmed}</span>
                )}
              </div>
            )}

            <label className="block text-xs font-medium text-slate-700">
              Notes
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
              >
                {saving ? 'Recording...' : 'Save record'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Update Outcome Modal */}
      <Modal
        open={Boolean(editingLog)}
        onClose={() => setEditingLog(null)}
        title="Update email outcome"
        subtitle={editingLog?.subject}
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleUpdateOutcome(e)} className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Reply / outcome status
            <select
              value={editOutcome}
              onChange={(e) => setEditOutcome(e.target.value as EmailReplyStatus)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
            >
              {REPLY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] text-slate-500">
            Selecting Replied immediately cancels future follow-ups. Selecting Unsubscribed or Bounced permanently suppresses this email and cancels follow-ups.
          </p>
          <label className="block text-xs font-medium text-slate-700">
            Gmail thread ID
            <input
              type="text"
              value={editThreadId}
              onChange={(e) => setEditThreadId(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono text-slate-900"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Notes
            <textarea
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingLog(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingLog}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
            >
              {updatingLog ? 'Updating...' : 'Save outcome'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
