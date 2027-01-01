import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { CrmRoute } from '../types/crm';
import {
  buildMonthlyActivitySeries,
  computeDashboardMetrics,
  formatDateShort,
  getTodayDateStr,
  isFollowUpDueToday,
  isFollowUpOverdue,
} from '../utils/crmLogic';

interface DashboardViewProps {
  onNavigate: (route: CrmRoute) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { leads, emailLogs, followUps, suppressionList, loading } = useCrm();
  const todayStr = getTodayDateStr();

  const metrics = useMemo(
    () => computeDashboardMetrics(leads, emailLogs, followUps, suppressionList, todayStr),
    [leads, emailLogs, followUps, suppressionList, todayStr]
  );

  const monthlySeries = useMemo(
    () => buildMonthlyActivitySeries(leads, emailLogs, followUps, todayStr, 6),
    [leads, emailLogs, followUps, todayStr]
  );

  const attentionFollowUps = useMemo(
    () =>
      followUps
        .filter((f) => isFollowUpOverdue(f, todayStr) || isFollowUpDueToday(f, todayStr))
        .slice(0, 6),
    [followUps, todayStr]
  );

  const recentEmails = useMemo(() => emailLogs.slice(0, 6), [emailLogs]);

  const kpis = [
    { label: 'Total leads', value: metrics.totalLeads, meta: 'All contacts in workspace' },
    { label: 'New leads added', value: metrics.newLeadsLast30d, meta: 'Last 30 days' },
    { label: 'Valid consent', value: metrics.validConsentLeads, meta: 'Eligible basis documented' },
    { label: 'Emails logged sent', value: metrics.emailsLoggedSent, meta: 'Manually confirmed sends' },
    { label: 'Follow-ups due today', value: metrics.followUpsDueToday, meta: formatDateShort(todayStr) },
    {
      label: 'Overdue follow-ups',
      value: metrics.overdueFollowUps,
      meta: metrics.overdueFollowUps > 0 ? 'Requires rescheduling' : 'None overdue',
      alert: metrics.overdueFollowUps > 0,
    },
    { label: 'Replies received', value: metrics.repliesReceived, meta: 'Stops future follow-ups' },
    { label: 'Unsubscribed contacts', value: metrics.unsubscribedContacts, meta: 'Permanently suppressed' },
  ];

  if (loading && leads.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Intro row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">
            Workspace overview
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Track consent-verified leads, confirmed manual sends, and upcoming business-day follow-ups.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('leads')}
            className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] transition-colors whitespace-nowrap"
          >
            Manage leads
          </button>
          <button
            type="button"
            onClick={() => onNavigate('email-history')}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Log email
          </button>
        </div>
      </div>

      {/* 8 Compact KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Key metrics">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col justify-between"
          >
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p
              className={`font-display text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums mt-2 ${
                item.alert ? 'text-red-700' : 'text-[#0F2547]'
              }`}
            >
              {item.value.toLocaleString()}
            </p>
            <p className={`text-[11px] mt-1 ${item.alert ? 'text-red-600' : 'text-slate-500'}`}>
              {item.meta}
            </p>
          </div>
        ))}
      </section>

      {/* Monthly Activity Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h3 className="text-base font-semibold text-[#0F2547]">Monthly activity</h3>
            <p className="text-xs text-slate-500">
              Leads added, manually confirmed emails sent, and replies recorded over the past 6 months.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2547] hover:underline whitespace-nowrap self-start sm:self-auto"
          >
            <span>Open full reports</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: '#64748B' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
              <Bar dataKey="leadsAdded" name="Leads Added" fill="#0F2547" radius={[4, 4, 0, 0]} />
              <Bar dataKey="emailsSent" name="Emails Logged Sent" fill="#3B6EA5" radius={[4, 4, 0, 0]} />
              <Bar dataKey="replies" name="Replies Received" fill="#16A34A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Bottom 2-column operational panels */}
      <div className="grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Follow-ups due & overdue */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2547]">Due & overdue follow-ups</h3>
              <p className="text-xs text-slate-500">Manual reminders requiring action today or earlier.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('follow-ups')}
              className="text-xs font-medium text-[#0F2547] hover:underline whitespace-nowrap"
            >
              View all
            </button>
          </div>
          {attentionFollowUps.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 flex-1 flex flex-col items-center justify-center">
              <p>No follow-ups are due today or overdue.</p>
              <button
                type="button"
                onClick={() => onNavigate('follow-ups')}
                className="mt-3 text-xs font-medium text-[#0F2547] hover:underline"
              >
                Schedule a follow-up for a consented lead
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 bg-slate-50/70">
                  <tr>
                    <th className="text-left font-medium px-6 py-2.5">Contact</th>
                    <th className="text-left font-medium px-4 py-2.5">Due date</th>
                    <th className="text-right font-medium px-6 py-2.5">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attentionFollowUps.map((f) => {
                    const overdue = isFollowUpOverdue(f, todayStr);
                    return (
                      <tr key={f.id} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3 min-w-0">
                          <p className="font-medium text-slate-900 truncate">{f.leadName}</p>
                          <p className="text-xs text-slate-500 truncate">{f.businessName}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateShort(f.dueDate)}
                        </td>
                        <td className="px-6 py-3 text-right text-xs font-medium whitespace-nowrap">
                          <span className={overdue ? 'text-red-700' : 'text-amber-700'}>
                            {overdue ? 'Overdue' : 'Due today'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Manual Email Activity */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2547]">Recent email activity</h3>
              <p className="text-xs text-slate-500">Latest manually recorded sends and replies.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('email-history')}
              className="text-xs font-medium text-[#0F2547] hover:underline whitespace-nowrap"
            >
              View history
            </button>
          </div>
          {recentEmails.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 flex-1 flex flex-col items-center justify-center">
              <p>No email activity has been logged yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('email-history')}
                className="mt-3 text-xs font-medium text-[#0F2547] hover:underline"
              >
                Record your first sent email or reply
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 bg-slate-50/70">
                  <tr>
                    <th className="text-left font-medium px-6 py-2.5">Subject</th>
                    <th className="text-left font-medium px-4 py-2.5">Type</th>
                    <th className="text-right font-medium px-6 py-2.5">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentEmails.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3 max-w-[240px]">
                        <p className="font-medium text-slate-900 truncate">{log.subject}</p>
                        <p className="text-xs text-slate-500 truncate">{log.leadEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {log.messageType}
                      </td>
                      <td className="px-6 py-3 text-right text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            log.replyStatus === 'Replied'
                              ? 'text-emerald-700'
                              : log.replyStatus === 'Bounced' || log.replyStatus === 'Unsubscribed'
                                ? 'text-red-700'
                                : 'text-slate-600'
                          }
                        >
                          {log.replyStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
