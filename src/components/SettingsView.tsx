import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import { logBackupExport, saveWorkspaceSettings } from '../firebase/crmService';
import { downloadTextFile } from '../utils/csvAndPdf';
import { buildCompliantFooter, getTodayDateStr } from '../utils/crmLogic';
import { settingsFormSchema } from '../utils/validation';

export function SettingsView() {
  const { user } = useAuth();
  const {
    settings,
    leads,
    emailAccounts,
    emailLogs,
    followUps,
    suppressionList,
    auditLogs,
    refresh,
    notify,
  } = useCrm();

  const [form, setForm] = useState({
    senderName: settings.senderName,
    companyName: settings.companyName,
    companyAddress: settings.companyAddress,
    contactEmail: settings.contactEmail,
    contactPhone: settings.contactPhone,
    unsubscribeInstructions: settings.unsubscribeInstructions,
    maxFollowUps: settings.maxFollowUps,
    defaultFollowUpGapDays: settings.defaultFollowUpGapDays,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      senderName: settings.senderName,
      companyName: settings.companyName,
      companyAddress: settings.companyAddress,
      contactEmail: settings.contactEmail,
      contactPhone: settings.contactPhone,
      unsubscribeInstructions: settings.unsubscribeInstructions,
      maxFollowUps: settings.maxFollowUps,
      defaultFollowUpGapDays: settings.defaultFollowUpGapDays,
    });
  }, [settings]);

  const footerPreview = buildCompliantFooter({
    ...form,
    ownerId: settings.ownerId,
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrors({});
    const parsed = settingsFormSchema.safeParse(form);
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
      await saveWorkspaceSettings(user.uid, user.email || '', parsed.data);
      notify('Workspace compliance and follow-up settings saved.');
      await refresh();
    } catch (err) {
      setErrors({ general: err instanceof Error ? err.message : 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleBackupExport = async () => {
    if (!user) return;
    const todayStr = getTodayDateStr();
    const payload = {
      exportedAt: new Date().toISOString(),
      workspaceOwner: user.email,
      appName: 'Code Nexts CRM',
      settings: form,
      counts: {
        leads: leads.length,
        emailAccounts: emailAccounts.length,
        emailLogs: emailLogs.length,
        followUps: followUps.length,
        suppressionList: suppressionList.length,
        auditLogs: auditLogs.length,
      },
      data: {
        leads,
        emailAccounts,
        emailLogs,
        followUps,
        suppressionList,
        auditLogs,
      },
    };
    downloadTextFile(
      `code-nexts-crm-backup-${todayStr}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    await logBackupExport(
      user.uid,
      user.email || '',
      `Exported full workspace backup (${leads.length} leads, ${emailLogs.length} email logs, ${suppressionList.length} suppressions).`
    );
    notify('Downloaded full JSON workspace backup.');
    await refresh();
  };

  const handleCopyFooter = async () => {
    try {
      await navigator.clipboard.writeText(footerPreview);
      notify('Copied message footer to clipboard.');
    } catch {
      notify('Select and copy the footer text manually.', 'info');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Settings & backup</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure sender identity, unsubscribe instructions, conservative follow-up caps, and data backups.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        {errors.general && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {errors.general}
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold text-[#0F2547] mb-1">Sender identity & contact info</h3>
          <p className="text-xs text-slate-500 mb-4">
            Included in message template footers to meet commercial outreach transparency rules.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Sender name *
              <input
                type="text"
                value={form.senderName}
                onChange={(e) => setForm({ ...form, senderName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.senderName && <span className="text-red-600 text-[11px] block mt-1">{errors.senderName}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Company / organization *
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.companyName && <span className="text-red-600 text-[11px] block mt-1">{errors.companyName}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Contact email *
              <input
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.contactEmail && <span className="text-red-600 text-[11px] block mt-1">{errors.contactEmail}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Contact phone
              <input
                type="text"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Registered business address *
              <input
                type="text"
                value={form.companyAddress}
                onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.companyAddress && <span className="text-red-600 text-[11px] block mt-1">{errors.companyAddress}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Unsubscribe instructions *
              <textarea
                rows={2}
                value={form.unsubscribeInstructions}
                onChange={(e) => setForm({ ...form, unsubscribeInstructions: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {errors.unsubscribeInstructions && (
                <span className="text-red-600 text-[11px] block mt-1">{errors.unsubscribeInstructions}</span>
              )}
            </label>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-[#0F2547] mb-1">Follow-up policy</h3>
          <p className="text-xs text-slate-500 mb-4">
            Defaults to a conservative maximum of 2 follow-ups. Sunday is always treated as a non-working day.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Maximum follow-ups per contact (1–5)
              <input
                type="number"
                min={1}
                max={5}
                value={form.maxFollowUps}
                onChange={(e) => setForm({ ...form, maxFollowUps: Number(e.target.value) || 2 })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Default spacing (business days)
              <input
                type="number"
                min={1}
                max={60}
                value={form.defaultFollowUpGapDays}
                onChange={(e) =>
                  setForm({ ...form, defaultFollowUpGapDays: Number(e.target.value) || 5 })
                }
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-slate-200">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save settings'}
          </button>
        </div>
      </form>

      {/* Compliant Footer Preview */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0F2547]">Compliant message footer preview</h3>
            <p className="text-xs text-slate-500">
              Include this block at the end of manual outreach emails.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyFooter()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
          {footerPreview}
        </pre>
      </section>

      {/* Data Backup */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0F2547]">Workspace backup export</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Download a complete JSON snapshot ({leads.length} leads, {emailAccounts.length} mailboxes, {emailLogs.length} email logs, {followUps.length} follow-ups, {suppressionList.length} suppressions).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleBackupExport()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download JSON backup</span>
        </button>
      </section>
    </div>
  );
}
