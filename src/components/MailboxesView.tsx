import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import {
  createEmailAccount,
  deleteEmailAccount,
  updateEmailAccount,
} from '../firebase/crmService';
import { ACCOUNT_STATUSES, type EmailAccount, type EmailAccountStatus } from '../types/crm';
import { buildAccountActivity, formatDateShort, getTodayDateStr } from '../utils/crmLogic';
import { emailAccountFormSchema } from '../utils/validation';
import { Modal } from './Modal';

export function MailboxesView() {
  const { user } = useAuth();
  const { emailAccounts, leads, emailLogs, refresh, notify } = useCrm();
  const todayStr = getTodayDateStr();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmailAccount | null>(null);
  const [form, setForm] = useState({
    displayName: '',
    emailAddress: '',
    status: 'Active' as EmailAccountStatus,
    dailySoftRefLimit: 25,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmailAccount | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  const accountActivity = useMemo(
    () => buildAccountActivity(emailAccounts, leads, emailLogs, todayStr),
    [emailAccounts, leads, emailLogs, todayStr]
  );

  const selectedLogs = useMemo(() => {
    if (!selectedAccountId) return [];
    return emailLogs.filter((l) => l.accountId === selectedAccountId).slice(0, 25);
  }, [emailLogs, selectedAccountId]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      displayName: '',
      emailAddress: '',
      status: 'Active',
      dailySoftRefLimit: 25,
      notes: '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (acc: EmailAccount) => {
    setEditing(acc);
    setForm({
      displayName: acc.displayName,
      emailAddress: acc.emailAddress,
      status: acc.status,
      dailySoftRefLimit: acc.dailySoftRefLimit,
      notes: acc.notes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrors({});
    const parsed = emailAccountFormSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        const key = String(iss.path[0] || 'general');
        if (!next[key]) next[key] = iss.message;
      });
      setErrors(next);
      return;
    }

    setSaving(true);
    try {
      const data = {
        displayName: parsed.data.displayName,
        emailAddress: parsed.data.emailAddress,
        status: parsed.data.status as EmailAccountStatus,
        dailySoftRefLimit: parsed.data.dailySoftRefLimit,
        notes: parsed.data.notes,
      };
      if (editing) {
        await updateEmailAccount(user.uid, user.email || '', editing.id, data);
        notify(`Updated mailbox ${data.displayName}.`);
      } else {
        await createEmailAccount(user.uid, user.email || '', data);
        notify(`Added mailbox ${data.displayName}.`);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setErrors({ general: err instanceof Error ? err.message : 'Unable to save mailbox.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleteTarget) return;
    try {
      await deleteEmailAccount(user.uid, user.email || '', deleteTarget);
      notify(`Removed mailbox ${deleteTarget.displayName}.`);
      if (selectedAccountId === deleteTarget.id) setSelectedAccountId('');
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove mailbox.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Email accounts</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            For tracking and reporting only. This workspace never rotates mailboxes or sends automated messages.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add mailbox</span>
        </button>
      </div>

      {/* Mailbox table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {emailAccounts.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-800">No mailboxes registered yet</p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Record the email account(s) you use for manual outreach so activity and replies stay attributed.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E]"
            >
              Add first mailbox
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Mailbox</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Assigned leads</th>
                  <th className="text-right font-medium px-4 py-3">Logged today</th>
                  <th className="text-right font-medium px-4 py-3">Total logged</th>
                  <th className="text-right font-medium px-4 py-3">Replies</th>
                  <th className="text-right font-medium px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailAccounts.map((acc) => {
                  const stats = accountActivity.find((r) => r.accountId === acc.id);
                  const isSelected = selectedAccountId === acc.id;
                  return (
                    <tr
                      key={acc.id}
                      onClick={() => setSelectedAccountId(isSelected ? '' : acc.id)}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-[#F3F6FA]' : 'hover:bg-slate-50/60'}`}
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{acc.displayName}</p>
                        <p className="font-mono text-xs text-slate-500">{acc.emailAddress}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium">
                        <span
                          className={
                            acc.status === 'Active'
                              ? 'text-emerald-700'
                              : acc.status === 'Paused'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }
                        >
                          {acc.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-800">
                        {stats?.assignedLeads ?? 0}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-800">
                        {stats?.sentToday ?? 0} / {acc.dailySoftRefLimit}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-800">
                        {stats?.totalSent ?? 0}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700 font-medium">
                        {stats?.replies ?? 0}
                      </td>
                      <td
                        className="px-5 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEdit(acc)}
                          aria-label={`Edit ${acc.displayName}`}
                          className="p-1.5 text-slate-500 hover:text-[#0F2547] hover:bg-slate-100 rounded-md"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          aria-label={`Remove ${acc.displayName}`}
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected account daily activity log */}
      {selectedAccountId && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2547]">
                Activity log for {emailAccounts.find((a) => a.id === selectedAccountId)?.displayName}
              </h3>
              <p className="text-xs text-slate-500">Latest manually confirmed messages and replies.</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedAccountId('')}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Clear selection
            </button>
          </div>
          {selectedLogs.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No email activity logged for this mailbox yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Date</th>
                    <th className="text-left font-medium px-4 py-2.5">Recipient</th>
                    <th className="text-left font-medium px-4 py-2.5">Subject</th>
                    <th className="text-left font-medium px-4 py-2.5">Type</th>
                    <th className="text-right font-medium px-5 py-2.5">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-5 py-2.5 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateShort(log.sentDate)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                        {log.leadEmail}
                      </td>
                      <td className="px-4 py-2.5 text-slate-900">{log.subject}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{log.messageType}</td>
                      <td className="px-5 py-2.5 text-right text-xs font-medium text-slate-700">
                        {log.replyStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit mailbox' : 'Register email account'}
        subtitle="Record mailboxes strictly for manual reporting attribution."
        maxWidth="lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {errors.general && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {errors.general}
            </div>
          )}
          <label className="block text-xs font-medium text-slate-700">
            Account display name *
            <input
              type="text"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              placeholder="e.g., Founder Direct"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
            {errors.displayName && <span className="text-red-600 text-[11px] block mt-1">{errors.displayName}</span>}
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Email address *
            <input
              type="email"
              value={form.emailAddress}
              onChange={(e) => setForm({ ...form, emailAddress: e.target.value })}
              placeholder="you@company.com"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
            {errors.emailAddress && <span className="text-red-600 text-[11px] block mt-1">{errors.emailAddress}</span>}
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Account status
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as EmailAccountStatus })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
              >
                {ACCOUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Daily reference ceiling
              <input
                type="number"
                min={1}
                max={500}
                value={form.dailySoftRefLimit}
                onChange={(e) => setForm({ ...form, dailySoftRefLimit: Number(e.target.value) || 25 })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
              />
            </label>
          </div>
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
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save mailbox' : 'Add mailbox'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove mailbox"
        maxWidth="md"
      >
        <p className="text-sm text-slate-600 mb-6">
          Remove tracking entry for <span className="font-semibold text-slate-900">{deleteTarget?.displayName}</span>? Historical email logs will retain the recorded email address.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-medium hover:bg-red-800"
          >
            Remove mailbox
          </button>
        </div>
      </Modal>
    </div>
  );
}
