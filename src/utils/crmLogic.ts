import type {
  EmailAccount,
  EmailLog,
  FollowUp,
  Lead,
  SuppressionEntry,
  WorkspaceSettings,
} from '../types/crm';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function computeEmailKey(ownerId: string, email: string): Promise<string> {
  const input = `${ownerId}:${normalizeEmail(email)}`;
  const data = new TextEncoder().encode(input);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getTodayDateStr(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '—';
  const dt = parseDateStr(dateStr);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function isSunday(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  return parseDateStr(dateStr).getDay() === 0;
}

export function shiftOffSunday(dateStr: string): string {
  const dt = parseDateStr(dateStr);
  if (dt.getDay() === 0) {
    dt.setDate(dt.getDate() + 1);
  }
  return getTodayDateStr(dt);
}

export function addBusinessDays(startDateStr: string, businessDays: number): string {
  const dt = parseDateStr(startDateStr);
  let remaining = Math.max(0, Math.floor(businessDays));
  while (remaining > 0) {
    dt.setDate(dt.getDate() + 1);
    if (dt.getDay() !== 0) {
      remaining -= 1;
    }
  }
  return getTodayDateStr(dt);
}

export function getWeekStartMonday(anchorDateStr: string): string {
  const dt = parseDateStr(anchorDateStr);
  const day = dt.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return getTodayDateStr(dt);
}

export function getWeekDays(anchorDateStr: string): string[] {
  const monday = parseDateStr(getWeekStartMonday(anchorDateStr));
  const days: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    days.push(getTodayDateStr(d));
  }
  return days;
}

export function getMonthGridDays(year: number, monthIndex: number): Array<{ dateStr: string; inCurrentMonth: boolean; isSunday: boolean }> {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const startDow = firstDay.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = startDow === 0 ? -6 : 1 - startDow;
  const gridStart = new Date(year, monthIndex, 1 + offsetToMonday, 12, 0, 0, 0);

  const cells: Array<{ dateStr: string; inCurrentMonth: boolean; isSunday: boolean }> = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    cells.push({
      dateStr: getTodayDateStr(d),
      inCurrentMonth: d.getMonth() === monthIndex,
      isSunday: d.getDay() === 0,
    });
  }
  return cells;
}

export function isEmailSuppressed(email: string, suppressionList: SuppressionEntry[]): boolean {
  const lower = normalizeEmail(email);
  return suppressionList.some((entry) => entry.emailLower === lower);
}

export function getEffectiveMaxFollowUps(lead: Lead, defaultMax: number): number {
  if (lead.maxFollowUpsOverride && lead.maxFollowUpsOverride > 0) {
    return lead.maxFollowUpsOverride;
  }
  return defaultMax || 2;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export function evaluateLeadOutreachEligibility(
  lead: Lead,
  suppressionList: SuppressionEntry[],
  emailLogs: EmailLog[],
  scheduledFollowUpsCount: number,
  defaultMaxFollowUps: number,
  forFollowUp: boolean
): EligibilityResult {
  const reasons: string[] = [];

  if (isEmailSuppressed(lead.email, suppressionList)) {
    reasons.push('Contact email is on the permanent suppression list.');
  }
  if (lead.consentStatus !== 'Valid') {
    reasons.push(`Consent status is "${lead.consentStatus}" (must be Valid).`);
  }
  if (lead.consentBasis === 'None') {
    reasons.push('No documented consent basis recorded.');
  }
  if (lead.consentEvidence.trim().length < 3) {
    reasons.push('Consent evidence is missing.');
  }
  if (!lead.consentDate || lead.consentDate.trim().length < 10) {
    reasons.push('Consent date is missing.');
  }
  if (lead.leadStatus === 'Disqualified') {
    reasons.push('Lead is marked Disqualified.');
  }

  const leadHasReply =
    lead.leadStatus === 'Replied' ||
    emailLogs.some(
      (log) =>
        log.leadId === lead.id &&
        (log.messageType === 'Reply' || log.replyStatus === 'Replied')
    );

  if (forFollowUp) {
    if (leadHasReply) {
      reasons.push('Reply received — all future follow-ups are stopped.');
    }
    const cap = getEffectiveMaxFollowUps(lead, defaultMaxFollowUps);
    const totalUsed = lead.followUpCount + scheduledFollowUpsCount;
    if (totalUsed >= cap) {
      reasons.push(`Maximum follow-up limit reached (${totalUsed}/${cap}).`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function isFollowUpOverdue(followUp: FollowUp, todayStr: string): boolean {
  return followUp.status === 'Scheduled' && followUp.dueDate < todayStr;
}

export function isFollowUpDueToday(followUp: FollowUp, todayStr: string): boolean {
  return followUp.status === 'Scheduled' && followUp.dueDate === todayStr;
}

export function buildCompliantFooter(settings: WorkspaceSettings): string {
  const lines = [
    '--',
    settings.senderName,
    settings.companyName,
    settings.companyAddress,
    settings.contactPhone
      ? `${settings.contactEmail} | ${settings.contactPhone}`
      : settings.contactEmail,
    '',
    settings.unsubscribeInstructions,
  ];
  return lines.join('\n');
}

export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const head = headers.map((h) => escapeCsvCell(h)).join(',');
  const body = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(','));
  return [head, ...body].join('\n');
}

export function parseCsv(csvText: string): { headers: string[]; rows: Array<Record<string, string>> } {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') {
        i += 1;
      }
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        records.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    records.push(row);
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h) => h.trim());
  const rows = records.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
}

export interface DashboardMetrics {
  totalLeads: number;
  newLeadsLast30d: number;
  validConsentLeads: number;
  emailsLoggedSent: number;
  followUpsDueToday: number;
  overdueFollowUps: number;
  repliesReceived: number;
  unsubscribedContacts: number;
  bouncedContacts: number;
  followUpsCompleted: number;
  convertedLeads: number;
  conversionRatePct: number;
}

export function computeDashboardMetrics(
  leads: Lead[],
  emailLogs: EmailLog[],
  followUps: FollowUp[],
  suppressionList: SuppressionEntry[],
  todayStr: string
): DashboardMetrics {
  const cutoffDt = parseDateStr(todayStr);
  cutoffDt.setDate(cutoffDt.getDate() - 30);
  const cutoff30 = getTodayDateStr(cutoffDt);

  const totalLeads = leads.length;
  const newLeadsLast30d = leads.filter((l) => l.createdDate >= cutoff30).length;
  const validConsentLeads = leads.filter((l) => l.consentStatus === 'Valid').length;
  const emailsLoggedSent = emailLogs.filter(
    (log) => log.messageType !== 'Reply' && log.manualSendConfirmed
  ).length;
  const followUpsDueToday = followUps.filter((f) => isFollowUpDueToday(f, todayStr)).length;
  const overdueFollowUps = followUps.filter((f) => isFollowUpOverdue(f, todayStr)).length;
  const repliesReceived = emailLogs.filter(
    (log) => log.messageType === 'Reply' || log.replyStatus === 'Replied'
  ).length;
  const unsubscribedContacts = suppressionList.filter(
    (s) => s.reason === 'Unsubscribed' || s.reason === 'Objected'
  ).length;
  const bouncedContacts =
    suppressionList.filter((s) => s.reason === 'Hard Bounce').length +
    emailLogs.filter(
      (log) =>
        log.replyStatus === 'Bounced' &&
        !suppressionList.some((s) => s.emailLower === normalizeEmail(log.leadEmail) && s.reason === 'Hard Bounce')
    ).length;
  const followUpsCompleted = followUps.filter((f) => f.status === 'Completed').length;
  const convertedLeads = leads.filter((l) => l.leadStatus === 'Converted').length;
  const conversionRatePct =
    totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0;

  return {
    totalLeads,
    newLeadsLast30d,
    validConsentLeads,
    emailsLoggedSent,
    followUpsDueToday,
    overdueFollowUps,
    repliesReceived,
    unsubscribedContacts,
    bouncedContacts,
    followUpsCompleted,
    convertedLeads,
    conversionRatePct,
  };
}

export interface MonthlyActivityPoint {
  monthKey: string;
  label: string;
  leadsAdded: number;
  emailsSent: number;
  replies: number;
  followUpsCompleted: number;
}

export function buildMonthlyActivitySeries(
  leads: Lead[],
  emailLogs: EmailLog[],
  followUps: FollowUp[],
  todayStr: string,
  monthsBack = 6
): MonthlyActivityPoint[] {
  const anchor = parseDateStr(todayStr);
  const series: MonthlyActivityPoint[] = [];

  for (let i = monthsBack - 1; i >= 0; i -= 1) {
    const dt = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1, 12, 0, 0, 0);
    const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

    const leadsAdded = leads.filter((l) => l.createdDate.startsWith(monthKey)).length;
    const emailsSent = emailLogs.filter(
      (e) => e.sentDate.startsWith(monthKey) && e.messageType !== 'Reply' && e.manualSendConfirmed
    ).length;
    const replies = emailLogs.filter(
      (e) => e.sentDate.startsWith(monthKey) && (e.messageType === 'Reply' || e.replyStatus === 'Replied')
    ).length;
    const followUpsCompleted = followUps.filter(
      (f) => f.status === 'Completed' && f.dueDate.startsWith(monthKey)
    ).length;

    series.push({ monthKey, label, leadsAdded, emailsSent, replies, followUpsCompleted });
  }
  return series;
}

export interface WeeklyLeadPoint {
  weekStart: string;
  label: string;
  leadsAdded: number;
  emailsSent: number;
}

export function buildWeeklyLeadSeries(
  leads: Lead[],
  emailLogs: EmailLog[],
  todayStr: string,
  weeksBack = 8
): WeeklyLeadPoint[] {
  const thisMonday = parseDateStr(getWeekStartMonday(todayStr));
  const series: WeeklyLeadPoint[] = [];

  for (let i = weeksBack - 1; i >= 0; i -= 1) {
    const start = new Date(thisMonday);
    start.setDate(thisMonday.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const startStr = getTodayDateStr(start);
    const endStr = getTodayDateStr(end);
    const label = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const leadsAdded = leads.filter((l) => l.createdDate >= startStr && l.createdDate <= endStr).length;
    const emailsSent = emailLogs.filter(
      (e) => e.sentDate >= startStr && e.sentDate <= endStr && e.messageType !== 'Reply' && e.manualSendConfirmed
    ).length;

    series.push({ weekStart: startStr, label, leadsAdded, emailsSent });
  }
  return series;
}

export interface AccountActivityRow {
  accountId: string;
  displayName: string;
  emailAddress: string;
  status: string;
  assignedLeads: number;
  sentToday: number;
  totalSent: number;
  replies: number;
  bounces: number;
}

export function buildAccountActivity(
  accounts: EmailAccount[],
  leads: Lead[],
  emailLogs: EmailLog[],
  todayStr: string
): AccountActivityRow[] {
  return accounts.map((acc) => {
    const assignedLeads = leads.filter((l) => l.assignedAccountId === acc.id).length;
    const accLogs = emailLogs.filter((e) => e.accountId === acc.id);
    const sentToday = accLogs.filter(
      (e) => e.sentDate === todayStr && e.messageType !== 'Reply' && e.manualSendConfirmed
    ).length;
    const totalSent = accLogs.filter((e) => e.messageType !== 'Reply' && e.manualSendConfirmed).length;
    const replies = accLogs.filter(
      (e) => e.messageType === 'Reply' || e.replyStatus === 'Replied'
    ).length;
    const bounces = accLogs.filter((e) => e.replyStatus === 'Bounced').length;
    return {
      accountId: acc.id,
      displayName: acc.displayName,
      emailAddress: acc.emailAddress,
      status: acc.status,
      assignedLeads,
      sentToday,
      totalSent,
      replies,
      bounces,
    };
  });
}

export function generateDocId(prefix: string): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && 'randomUUID' in globalThis.crypto
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
