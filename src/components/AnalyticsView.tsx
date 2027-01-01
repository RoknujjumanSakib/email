import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { downloadTextFile, exportAnalyticsPdf } from '../utils/csvAndPdf';
import {
  buildAccountActivity,
  buildMonthlyActivitySeries,
  buildWeeklyLeadSeries,
  computeDashboardMetrics,
  getTodayDateStr,
  serializeCsv,
} from '../utils/crmLogic';

export function AnalyticsView() {
  const { leads, emailAccounts, emailLogs, followUps, suppressionList, settings, notify } = useCrm();
  const todayStr = getTodayDateStr();

  const metrics = useMemo(
    () => computeDashboardMetrics(leads, emailLogs, followUps, suppressionList, todayStr),
    [leads, emailLogs, followUps, suppressionList, todayStr]
  );

  const monthlySeries = useMemo(
    () => buildMonthlyActivitySeries(leads, emailLogs, followUps, todayStr, 6),
    [leads, emailLogs, followUps, todayStr]
  );

  const weeklySeries = useMemo(
    () => buildWeeklyLeadSeries(leads, emailLogs, todayStr, 8),
    [leads, emailLogs, todayStr]
  );

  const accountRows = useMemo(
    () => buildAccountActivity(emailAccounts, leads, emailLogs, todayStr),
    [emailAccounts, leads, emailLogs, todayStr]
  );

  const handleExportCsv = () => {
    const csv = serializeCsv(
      ['period', 'leadsAdded', 'emailsSent', 'replies', 'followUpsCompleted'],
      monthlySeries.map((m) => ({
        period: m.label,
        leadsAdded: m.leadsAdded,
        emailsSent: m.emailsSent,
        replies: m.replies,
        followUpsCompleted: m.followUpsCompleted,
      }))
    );
    downloadTextFile(
      `code-nexts-analytics-${todayStr}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    notify('Exported analytics summary to CSV.');
  };

  const handleExportPdf = () => {
    exportAnalyticsPdf(metrics, monthlySeries, accountRows, settings.companyName, todayStr);
    notify('Downloaded PDF compliance & activity report.');
  };

  const summaryCards = [
    { label: 'Conversion rate', value: `${metrics.conversionRatePct}%`, meta: `${metrics.convertedLeads} of ${metrics.totalLeads} converted` },
    { label: 'Manual emails sent', value: metrics.emailsLoggedSent, meta: 'Confirmed send logs only' },
    { label: 'Follow-ups completed', value: metrics.followUpsCompleted, meta: 'Completed reminders' },
    { label: 'Replies received', value: metrics.repliesReceived, meta: 'Stops future follow-ups' },
    { label: 'Unsubscribed / objected', value: metrics.unsubscribedContacts, meta: 'Permanent suppression' },
    { label: 'Bounces recorded', value: metrics.bouncedContacts, meta: 'Hard bounces suppressed' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Analytics & reports</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Weekly and monthly outreach metrics based strictly on verified manual logs.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {summaryCards.map((c) => (
          <div key={c.label} className="bg-white border border-slate-200 rounded-xl px-5 py-4">
            <p className="text-xs font-medium text-slate-500">{c.label}</p>
            <p className="font-display text-2xl font-semibold text-[#0F2547] tabular-nums mt-2">
              {c.value}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">{c.meta}</p>
          </div>
        ))}
      </div>

      {/* Weekly & Monthly Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#0F2547]">New leads & logged emails per week</h3>
          <p className="text-xs text-slate-500 mb-4">Trailing 8 weeks (Monday–Sunday).</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Line type="monotone" dataKey="leadsAdded" name="New Leads" stroke="#0F2547" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="emailsSent" name="Logged Sends" stroke="#3B6EA5" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#0F2547]">Monthly activity comparison</h3>
          <p className="text-xs text-slate-500 mb-4">Trailing 6 months across leads, sends, and follow-ups.</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar dataKey="leadsAdded" name="Leads" fill="#0F2547" radius={[3, 3, 0, 0]} />
                <Bar dataKey="emailsSent" name="Sent" fill="#3B6EA5" radius={[3, 3, 0, 0]} />
                <Bar dataKey="followUpsCompleted" name="Follow-ups Done" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Account-wise Activity */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-[#0F2547]">Account-wise activity</h3>
          <p className="text-xs text-slate-500">Reporting breakdown per tracked mailbox.</p>
        </div>
        {accountRows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            No mailboxes registered yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Mailbox</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Assigned leads</th>
                  <th className="text-right font-medium px-4 py-3">Sent today</th>
                  <th className="text-right font-medium px-4 py-3">Total sent</th>
                  <th className="text-right font-medium px-4 py-3">Replies</th>
                  <th className="text-right font-medium px-5 py-3">Bounces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accountRows.map((row) => (
                  <tr key={row.accountId}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{row.displayName}</p>
                      <p className="font-mono text-xs text-slate-500">{row.emailAddress}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{row.status}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.assignedLeads}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.sentToday}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.totalSent}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-medium">{row.replies}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-red-700">{row.bounces}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
