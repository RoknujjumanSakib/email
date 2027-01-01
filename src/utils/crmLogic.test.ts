import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBusinessDays,
  buildAccountActivity,
  buildCompliantFooter,
  buildMonthlyActivitySeries,
  computeDashboardMetrics,
  computeEmailKey,
  escapeCsvCell,
  evaluateLeadOutreachEligibility,
  isSunday,
  normalizeEmail,
  parseCsv,
  serializeCsv,
  shiftOffSunday,
} from './crmLogic';
import type { EmailAccount, EmailLog, FollowUp, Lead, SuppressionEntry, WorkspaceSettings } from '../types/crm';

const baseLead: Lead = {
  id: 'lead_1',
  ownerId: 'user_1',
  contactName: 'Ava Patel',
  businessName: 'Northstar Logistics',
  businessWebsite: 'https://northstar.example',
  email: 'Ava@Northstar.Example',
  emailLower: 'ava@northstar.example',
  emailKey: 'a'.repeat(64),
  country: 'USA',
  location: 'Chicago, IL',
  industry: 'Logistics',
  leadSource: 'Website Form',
  assignedOwner: 'Alex',
  assignedAccountId: 'acc_1',
  consentStatus: 'Valid',
  consentBasis: 'Express Opt-in',
  consentEvidence: 'Submitted consultation form #4821 on website',
  consentDate: '2026-12-10',
  notes: '',
  leadStatus: 'Qualified',
  followUpCount: 0,
  maxFollowUpsOverride: 0,
  createdDate: '2026-12-15',
};

test('normalizeEmail trims and lowercases', () => {
  assert.equal(normalizeEmail('  Hello@Example.COM '), 'hello@example.com');
});

test('computeEmailKey produces deterministic 64-char hex scoped by owner', async () => {
  const k1 = await computeEmailKey('uidA', 'TEST@Example.com');
  const k2 = await computeEmailKey('uidA', 'test@example.com');
  const k3 = await computeEmailKey('uidB', 'test@example.com');
  assert.equal(k1.length, 64);
  assert.match(k1, /^[a-f0-9]{64}$/);
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('Sunday non-working day checks and business day shifting', () => {
  // 2027-01-03 is a Sunday
  assert.equal(isSunday('2027-01-03'), true);
  assert.equal(isSunday('2027-01-04'), false);
  assert.equal(shiftOffSunday('2027-01-03'), '2027-01-04');
  assert.equal(shiftOffSunday('2027-01-04'), '2027-01-04');
  // Adding 2 business days from Saturday 2027-01-02 skips Sunday 2027-01-03 -> Mon Jan 4, Tue Jan 5
  assert.equal(addBusinessDays('2027-01-02', 2), '2027-01-05');
});

test('evaluateLeadOutreachEligibility requires valid consent basis and stops on reply or suppression', () => {
  const ok = evaluateLeadOutreachEligibility(baseLead, [], [], 0, 2, true);
  assert.equal(ok.eligible, true);

  const missingEvidence = { ...baseLead, consentEvidence: '' };
  assert.equal(evaluateLeadOutreachEligibility(missingEvidence, [], [], 0, 2, true).eligible, false);

  const pending = { ...baseLead, consentStatus: 'Pending' as const };
  assert.equal(evaluateLeadOutreachEligibility(pending, [], [], 0, 2, false).eligible, false);

  const suppression: SuppressionEntry[] = [
    {
      id: 'sup_1',
      ownerId: 'user_1',
      email: 'ava@northstar.example',
      emailLower: 'ava@northstar.example',
      leadId: 'lead_1',
      reason: 'Unsubscribed',
      notes: '',
      suppressedDate: '2026-12-20',
    },
  ];
  assert.equal(evaluateLeadOutreachEligibility(baseLead, suppression, [], 0, 2, true).eligible, false);

  const repliedLog: EmailLog[] = [
    {
      id: 'log_1',
      ownerId: 'user_1',
      leadId: 'lead_1',
      leadName: 'Ava Patel',
      leadEmail: 'ava@northstar.example',
      accountId: 'acc_1',
      accountEmail: 'sales@codenexts.com',
      subject: 'Re: Intro',
      sentAt: '2026-12-20T10:00',
      sentDate: '2026-12-20',
      messageType: 'Reply',
      gmailThreadId: 'th_1',
      manualSendConfirmed: true,
      replyStatus: 'Replied',
      notes: '',
    },
  ];
  assert.equal(evaluateLeadOutreachEligibility(baseLead, [], repliedLog, 0, 2, true).eligible, false);
  // Maximum follow-up cap (default 2)
  assert.equal(evaluateLeadOutreachEligibility(baseLead, [], [], 2, 2, true).eligible, false);
});

test('CSV serialization neutralizes formula injection and parses quoted fields', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  const csv = serializeCsv(
    ['contactName', 'notes'],
    [{ contactName: 'Jane, Doe', notes: 'Said "Hello"\nLine 2' }]
  );
  const parsed = parseCsv(csv);
  assert.deepEqual(parsed.headers, ['contactName', 'notes']);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].contactName, 'Jane, Doe');
  assert.equal(parsed.rows[0].notes, 'Said "Hello"\nLine 2');
});

test('buildCompliantFooter includes sender identity, contact info, and unsubscribe instructions', () => {
  const settings: WorkspaceSettings = {
    ownerId: 'user_1',
    senderName: 'Sam Rivera',
    companyName: 'Code Nexts LLC',
    companyAddress: '100 Market St, San Francisco, CA',
    contactEmail: 'hello@codenexts.com',
    contactPhone: '+1 555-0100',
    unsubscribeInstructions: 'Reply STOP or email hello@codenexts.com to unsubscribe immediately.',
    maxFollowUps: 2,
    defaultFollowUpGapDays: 5,
  };
  const footer = buildCompliantFooter(settings);
  assert.ok(footer.includes('Sam Rivera'));
  assert.ok(footer.includes('Code Nexts LLC'));
  assert.ok(footer.includes('100 Market St'));
  assert.ok(footer.includes('hello@codenexts.com'));
  assert.ok(footer.includes('unsubscribe'));
});

test('Dashboard metrics, monthly activity, and account breakdown compute accurately', () => {
  const leads: Lead[] = [
    baseLead,
    { ...baseLead, id: 'lead_2', emailLower: 'b@x.com', leadStatus: 'Converted', createdDate: '2027-01-01' },
  ];
  const accounts: EmailAccount[] = [
    {
      id: 'acc_1',
      ownerId: 'user_1',
      displayName: 'Main Outreach',
      emailAddress: 'sales@codenexts.com',
      status: 'Active',
      dailySoftRefLimit: 25,
      notes: '',
    },
  ];
  const logs: EmailLog[] = [
    {
      id: 'log_1',
      ownerId: 'user_1',
      leadId: 'lead_1',
      leadName: 'Ava Patel',
      leadEmail: 'ava@northstar.example',
      accountId: 'acc_1',
      accountEmail: 'sales@codenexts.com',
      subject: 'Hello',
      sentAt: '2027-01-01T09:00',
      sentDate: '2027-01-01',
      messageType: 'Initial',
      gmailThreadId: 't1',
      manualSendConfirmed: true,
      replyStatus: 'Replied',
      notes: '',
    },
  ];
  const followUps: FollowUp[] = [
    {
      id: 'fu_1',
      ownerId: 'user_1',
      leadId: 'lead_2',
      leadName: 'Ava',
      businessName: 'Northstar',
      leadEmail: 'b@x.com',
      accountId: 'acc_1',
      dueDate: '2026-12-30',
      sequenceNumber: 1,
      status: 'Scheduled',
      subjectTemplate: '',
      notes: '',
    },
    {
      id: 'fu_2',
      ownerId: 'user_1',
      leadId: 'lead_2',
      leadName: 'Ava',
      businessName: 'Northstar',
      leadEmail: 'b@x.com',
      accountId: 'acc_1',
      dueDate: '2027-01-01',
      sequenceNumber: 2,
      status: 'Scheduled',
      subjectTemplate: '',
      notes: '',
    },
  ];

  const metrics = computeDashboardMetrics(leads, logs, followUps, [], '2027-01-01');
  assert.equal(metrics.totalLeads, 2);
  assert.equal(metrics.validConsentLeads, 2);
  assert.equal(metrics.emailsLoggedSent, 1);
  assert.equal(metrics.repliesReceived, 1);
  assert.equal(metrics.overdueFollowUps, 1);
  assert.equal(metrics.followUpsDueToday, 1);
  assert.equal(metrics.conversionRatePct, 50);

  const monthly = buildMonthlyActivitySeries(leads, logs, followUps, '2027-01-01', 6);
  assert.equal(monthly.length, 6);
  assert.equal(monthly[5].monthKey, '2027-01');
  assert.equal(monthly[5].emailsSent, 1);

  const accountRows = buildAccountActivity(accounts, leads, logs, '2027-01-01');
  assert.equal(accountRows.length, 1);
  assert.equal(accountRows[0].sentToday, 1);
  assert.equal(accountRows[0].assignedLeads, 2);
  assert.equal(accountRows[0].replies, 1);
});
