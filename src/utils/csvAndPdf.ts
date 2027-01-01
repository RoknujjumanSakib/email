import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AccountActivityRow, DashboardMetrics, MonthlyActivityPoint } from './crmLogic';

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAnalyticsPdf(
  metrics: DashboardMetrics,
  monthly: MonthlyActivityPoint[],
  accountRows: AccountActivityRow[],
  companyName: string,
  generatedDate: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 37, 71);
  doc.text('Code Nexts CRM — Activity & Compliance Report', 40, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Organization: ${companyName}   |   Generated: ${generatedDate}`, 40, 66);

  autoTable(doc, {
    startY: 84,
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Total Leads', String(metrics.totalLeads), 'New Leads (30d)', String(metrics.newLeadsLast30d)],
      ['Valid Consent Leads', String(metrics.validConsentLeads), 'Manual Emails Sent', String(metrics.emailsLoggedSent)],
      ['Follow-ups Completed', String(metrics.followUpsCompleted), 'Replies Received', String(metrics.repliesReceived)],
      ['Unsubscribed / Objected', String(metrics.unsubscribedContacts), 'Bounced Contacts', String(metrics.bouncedContacts)],
      ['Converted Leads', String(metrics.convertedLeads), 'Conversion Rate', `${metrics.conversionRatePct}%`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 37, 71], fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 240;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 37, 71);
  doc.text('Monthly Activity Breakdown', 40, afterSummaryY + 28);

  autoTable(doc, {
    startY: afterSummaryY + 38,
    head: [['Month', 'Leads Added', 'Emails Sent (Logged)', 'Replies', 'Follow-ups Completed']],
    body: monthly.map((m) => [
      m.label,
      String(m.leadsAdded),
      String(m.emailsSent),
      String(m.replies),
      String(m.followUpsCompleted),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 37, 71], fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const afterMonthlyY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 420;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 37, 71);
  doc.text('Mailbox Account Activity', 40, afterMonthlyY + 28);

  autoTable(doc, {
    startY: afterMonthlyY + 38,
    head: [['Account', 'Email', 'Status', 'Leads', 'Total Sent', 'Replies', 'Bounces']],
    body:
      accountRows.length > 0
        ? accountRows.map((a) => [
            a.displayName,
            a.emailAddress,
            a.status,
            String(a.assignedLeads),
            String(a.totalSent),
            String(a.replies),
            String(a.bounces),
          ])
        : [['No mailboxes recorded', '—', '—', '0', '0', '0', '0']],
    theme: 'striped',
    headStyles: { fillColor: [15, 37, 71], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 5 },
  });

  doc.save(`code-nexts-crm-report-${generatedDate}.pdf`);
}
