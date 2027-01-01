import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, Check, Plus, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import {
  finishFollowUp,
  rescheduleFollowUp,
  scheduleFollowUp,
} from '../firebase/crmService';
import type { FollowUp } from '../types/crm';
import {
  addBusinessDays,
  evaluateLeadOutreachEligibility,
  formatDateShort,
  getEffectiveMaxFollowUps,
  getTodayDateStr,
  isFollowUpDueToday,
  isFollowUpOverdue,
  isSunday,
} from '../utils/crmLogic';
import { followUpFormSchema } from '../utils/validation';
import { Modal } from './Modal';

type FollowUpFilter = 'SCHEDULED' | 'OVERDUE' | 'DUE_TODAY' | 'CLOSED' | 'ALL';

export function FollowUpsView() {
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
  const todayStr = getTodayDateStr();

  const [filter, setFilter] = useState<FollowUpFilter>('SCHEDULED');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    leadId: '',
    accountId: '',
    dueDate: addBusinessDays(todayStr, settings.defaultFollowUpGapDays || 5),
    subjectTemplate: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState<FollowUp | null>(null);
  const [newDate, setNewDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduling, setRescheduling] = useState(false);

  const eligibleLeads = useMemo(() => {
    return leads
      .map((lead) => {
        const scheduledCount = followUps.filter(
          (f) => f.leadId === lead.id && f.status === 'Scheduled'
        ).length;
        const result = evaluateLeadOutreachEligibility(
          lead,
          suppressionList,
          emailLogs,
          scheduledCount,
          settings.maxFollowUps,
          true
        );
        return { lead, scheduledCount, ...result };
      })
      .filter((item) => item.eligible);
  }, [leads, followUps, suppressionList, emailLogs, settings.maxFollowUps]);

  const filteredFollowUps = useMemo(() => {
    return followUps.filter((f) => {
      if (filter === 'SCHEDULED') return f.status === 'Scheduled';
      if (filter === 'OVERDUE') return isFollowUpOverdue(f, todayStr);
      if (filter === 'DUE_TODAY') return isFollowUpDueToday(f, todayStr);
      if (filter === 'CLOSED') return f.status !== 'Scheduled';
      return true;
    });
  }, [followUps, filter, todayStr]);

  const openScheduleModal = () => {
    const first = eligibleLeads[0]?.lead;
    setForm({
      leadId: first?.id || '',
      accountId: first?.assignedAccountId || emailAccounts[0]?.id || '',
      dueDate: addBusinessDays(todayStr, settings.defaultFollowUpGapDays || 5),
      subjectTemplate: '',
      notes: '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrors({});

    const parsed = followUpFormSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        const key = String(iss.path[0] || 'general');
        if (!next[key]) next[key] = iss.message;
      });
      setErrors(next);
      return;
    }

    if (isSunday(parsed.data.dueDate)) {
      setErrors({ dueDate: 'Sunday is a non-working day. Select Monday through Saturday.' });
      return;
    }

    const lead = leads.find((l) => l.id === parsed.data.leadId);
    if (!lead) {
      setErrors({ leadId: 'Select an eligible lead.' });
      return;
    }

    const scheduledCount = followUps.filter(
      (f) => f.leadId === lead.id && f.status === 'Scheduled'
    ).length;
    const check = evaluateLeadOutreachEligibility(
      lead,
      suppressionList,
      emailLogs,
      scheduledCount,
      settings.maxFollowUps,
      true
    );
    if (!check.eligible) {
      setErrors({ leadId: check.reasons.join(' ') });
      return;
    }

    const sequenceNumber = lead.followUpCount + scheduledCount + 1;
    const maxAllowed = getEffectiveMaxFollowUps(lead, settings.maxFollowUps);
    if (sequenceNumber > maxAllowed) {
      setErrors({ leadId: `Maximum follow-up cap reached (${maxAllowed}).` });
      return;
    }

    setSaving(true);
    try {
      await scheduleFollowUp(user.uid, user.email || '', lead, {
        accountId: parsed.data.accountId,
        dueDate: parsed.data.dueDate,
        sequenceNumber,
        subjectTemplate: parsed.data.subjectTemplate,
        notes: parsed.data.notes,
      });
      notify(`Scheduled follow-up #${sequenceNumber} for ${lead.contactName} on ${parsed.data.dueDate}.`);
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setErrors({ general: err instanceof Error ? err.message : 'Unable to schedule follow-up.' });
    } finally {
      setSaving(false);
    }
  };

  const handleOutcome = async (
    followUp: FollowUp,
    outcome: 'Completed' | 'Cancelled - Replied' | 'Cancelled - Manual'
  ) => {
    if (!user) return;
    try {
      const lead = leads.find((l) => l.id === followUp.leadId);
      await finishFollowUp(user.uid, user.email || '', followUp, outcome, lead, followUps);
      notify(
        outcome === 'Cancelled - Replied'
          ? 'Marked replied — all pending follow-ups for this contact stopped.'
          : `Follow-up marked ${outcome}.`
      );
      await refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update follow-up.', 'error');
    }
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !rescheduleTarget) return;
    setRescheduleError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      setRescheduleError('Select a valid date.');
      return;
    }
    if (isSunday(newDate)) {
      setRescheduleError('Sunday is a non-working day. Choose Monday through Saturday.');
      return;
    }

    setRescheduling(true);
    try {
      await rescheduleFollowUp(user.uid, user.email || '', rescheduleTarget, newDate);
      notify(`Rescheduled follow-up to ${formatDateShort(newDate)}.`);
      setRescheduleTarget(null);
      await refresh();
    } catch (err) {
      setRescheduleError(err instanceof Error ? err.message : 'Unable to reschedule.');
    } finally {
      setRescheduling(false);
    }
  };

  const filterTabs: Array<{ id: FollowUpFilter; label: string }> = [
    { id: 'SCHEDULED', label: 'Scheduled' },
    { id: 'OVERDUE', label: 'Overdue' },
    { id: 'DUE_TODAY', label: 'Due today' },
    { id: 'CLOSED', label: 'Closed' },
    { id: 'ALL', label: 'All' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Follow-ups</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Manual reminder queue · Max {settings.maxFollowUps} follow-up(s) per contact · Sunday non-working · No automated sending
          </p>
        </div>
        <button
          type="button"
          onClick={openScheduleModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Schedule follow-up</span>
        </button>
      </div>

      {/* Segmented Filter Control */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-white text-[#0F2547] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredFollowUps.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-800">No follow-ups in this view</p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Only contacts with valid consent basis, evidence, and no reply or suppression are eligible.
            </p>
            <button
              type="button"
              onClick={openScheduleModal}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E]"
            >
              Schedule follow-up
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Contact & Business</th>
                  <th className="text-left font-medium px-4 py-3">Sequence</th>
                  <th className="text-left font-medium px-4 py-3">Due date</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFollowUps.map((f) => {
                  const overdue = isFollowUpOverdue(f, todayStr);
                  const dueToday = isFollowUpDueToday(f, todayStr);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 align-top">
                        <p className="font-medium text-slate-900">{f.leadName}</p>
                        <p className="text-xs text-slate-500">
                          {f.businessName} · <span className="font-mono">{f.leadEmail}</span>
                        </p>
                        {f.subjectTemplate && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Topic: {f.subjectTemplate}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 tabular-nums align-top whitespace-nowrap">
                        Follow-up #{f.sequenceNumber}
                      </td>
                      <td className="px-4 py-3.5 text-xs tabular-nums align-top whitespace-nowrap">
                        <span className={overdue ? 'text-red-700 font-medium' : dueToday ? 'text-amber-700 font-medium' : 'text-slate-700'}>
                          {formatDateShort(f.dueDate)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium align-top whitespace-nowrap">
                        <span
                          className={
                            overdue
                              ? 'text-red-700'
                              : dueToday
                                ? 'text-amber-700'
                                : f.status === 'Completed'
                                  ? 'text-emerald-700'
                                  : f.status.startsWith('Cancelled')
                                    ? 'text-slate-500'
                                    : 'text-[#0F2547]'
                          }
                        >
                          {overdue ? 'Overdue' : dueToday ? 'Due today' : f.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap align-top">
                        {f.status === 'Scheduled' ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleTarget(f);
                                setNewDate(f.dueDate);
                                setRescheduleError('');
                              }}
                              title="Reschedule"
                              aria-label={`Reschedule follow-up for ${f.leadName}`}
                              className="p-1.5 text-slate-500 hover:text-[#0F2547] hover:bg-slate-100 rounded-md"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOutcome(f, 'Completed')}
                              title="Mark completed"
                              aria-label={`Mark follow-up completed for ${f.leadName}`}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOutcome(f, 'Cancelled - Replied')}
                              title="Stop (reply received)"
                              aria-label={`Stop follow-ups for ${f.leadName} (reply received)`}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-[#0F2547] hover:bg-slate-100 rounded-md"
                            >
                              Replied
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOutcome(f, 'Cancelled - Manual')}
                              title="Cancel follow-up"
                              aria-label={`Cancel follow-up for ${f.leadName}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Locked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Schedule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule follow-up reminder"
        subtitle={`Eligible contacts only (${eligibleLeads.length} available). Sunday is disabled as a non-working day.`}
        maxWidth="lg"
      >
        {eligibleLeads.length === 0 ? (
          <p className="text-sm text-slate-600 py-4">
            No leads are currently eligible for follow-up scheduling. Ensure a lead has Valid consent, documented basis & evidence, has not replied or been suppressed, and is under the maximum follow-up cap ({settings.maxFollowUps}).
          </p>
        ) : (
          <form onSubmit={(e) => void handleSchedule(e)} className="space-y-4">
            {errors.general && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {errors.general}
              </div>
            )}
            <label className="block text-xs font-medium text-slate-700">
              Eligible lead *
              <select
                value={form.leadId}
                onChange={(e) => setForm({ ...form, leadId: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
              >
                {eligibleLeads.map(({ lead, scheduledCount }) => {
                  const cap = getEffectiveMaxFollowUps(lead, settings.maxFollowUps);
                  return (
                    <option key={lead.id} value={lead.id}>
                      {lead.contactName} — {lead.businessName} ({lead.followUpCount + scheduledCount}/{cap} used)
                    </option>
                  );
                })}
              </select>
              {errors.leadId && <span className="text-red-600 text-[11px] block mt-1">{errors.leadId}</span>}
            </label>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Business due date (Mon–Sat) *
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
                {errors.dueDate && <span className="text-red-600 text-[11px] block mt-1">{errors.dueDate}</span>}
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Mailbox (tracking only)
                <select
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  <option value="">Default / Unassigned</option>
                  {emailAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.displayName} ({a.emailAddress})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Topic / planned subject
              <input
                type="text"
                value={form.subjectTemplate}
                onChange={(e) => setForm({ ...form, subjectTemplate: e.target.value })}
                placeholder="e.g., Quick check-in on your inquiry"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>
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
                {saving ? 'Scheduling...' : 'Save follow-up'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule follow-up"
        subtitle={rescheduleTarget ? `${rescheduleTarget.leadName} · ${rescheduleTarget.businessName}` : ''}
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleReschedule(e)} className="space-y-4">
          {rescheduleError && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {rescheduleError}
            </div>
          )}
          <label className="block text-xs font-medium text-slate-700">
            New business day (Mon–Sat)
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRescheduleTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rescheduling}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
            >
              {rescheduling ? 'Moving...' : 'Move task'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
