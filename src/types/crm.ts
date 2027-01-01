export type ConsentStatus = 'Pending' | 'Valid' | 'Withdrawn' | 'Unsubscribed' | 'Bounced';

export type ConsentBasis =
  | 'None'
  | 'Express Opt-in'
  | 'Inbound Inquiry'
  | 'Existing Customer'
  | 'Event Contact'
  | 'Contractual'
  | 'Other Documented Basis';

export type LeadStatus =
  | 'New'
  | 'Qualified'
  | 'Contacted'
  | 'Replied'
  | 'Converted'
  | 'Disqualified';

export type EmailAccountStatus = 'Active' | 'Paused' | 'Archived';

export type EmailMessageType = 'Initial' | 'Follow-up' | 'Reply';

export type EmailReplyStatus =
  | 'Awaiting Reply'
  | 'Replied'
  | 'Bounced'
  | 'No Reply'
  | 'Unsubscribed';

export type FollowUpStatus =
  | 'Scheduled'
  | 'Completed'
  | 'Cancelled - Replied'
  | 'Cancelled - Suppressed'
  | 'Cancelled - Manual';

export type SuppressionReason =
  | 'Unsubscribed'
  | 'Objected'
  | 'Hard Bounce'
  | 'Manual Block';

export type AuditEntityType =
  | 'Lead'
  | 'EmailAccount'
  | 'EmailLog'
  | 'FollowUp'
  | 'Suppression'
  | 'Settings'
  | 'Backup';

export type CrmRoute =
  | 'dashboard'
  | 'leads'
  | 'follow-ups'
  | 'calendar'
  | 'email-history'
  | 'mailboxes'
  | 'suppression'
  | 'analytics'
  | 'audit-log'
  | 'settings';

export interface WorkspaceSettings {
  ownerId: string;
  senderName: string;
  companyName: string;
  companyAddress: string;
  contactEmail: string;
  contactPhone: string;
  unsubscribeInstructions: string;
  maxFollowUps: number;
  defaultFollowUpGapDays: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Lead {
  id: string;
  ownerId: string;
  contactName: string;
  businessName: string;
  businessWebsite: string;
  email: string;
  emailLower: string;
  emailKey: string;
  country: string;
  location: string;
  industry: string;
  leadSource: string;
  assignedOwner: string;
  assignedAccountId: string;
  consentStatus: ConsentStatus;
  consentBasis: ConsentBasis;
  consentEvidence: string;
  consentDate: string;
  notes: string;
  leadStatus: LeadStatus;
  followUpCount: number;
  maxFollowUpsOverride: number;
  createdDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailAccount {
  id: string;
  ownerId: string;
  displayName: string;
  emailAddress: string;
  status: EmailAccountStatus;
  dailySoftRefLimit: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailLog {
  id: string;
  ownerId: string;
  leadId: string;
  leadName: string;
  leadEmail: string;
  accountId: string;
  accountEmail: string;
  subject: string;
  sentAt: string;
  sentDate: string;
  messageType: EmailMessageType;
  gmailThreadId: string;
  manualSendConfirmed: boolean;
  replyStatus: EmailReplyStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FollowUp {
  id: string;
  ownerId: string;
  leadId: string;
  leadName: string;
  businessName: string;
  leadEmail: string;
  accountId: string;
  dueDate: string;
  sequenceNumber: number;
  status: FollowUpStatus;
  subjectTemplate: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuppressionEntry {
  id: string;
  ownerId: string;
  email: string;
  emailLower: string;
  leadId: string;
  reason: SuppressionReason;
  notes: string;
  suppressedDate: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  actorEmail: string;
  createdAt?: unknown;
}

export const CONSENT_STATUSES: ConsentStatus[] = [
  'Pending',
  'Valid',
  'Withdrawn',
  'Unsubscribed',
  'Bounced',
];

export const CONSENT_BASES: ConsentBasis[] = [
  'None',
  'Express Opt-in',
  'Inbound Inquiry',
  'Existing Customer',
  'Event Contact',
  'Contractual',
  'Other Documented Basis',
];

export const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Qualified',
  'Contacted',
  'Replied',
  'Converted',
  'Disqualified',
];

export const ACCOUNT_STATUSES: EmailAccountStatus[] = ['Active', 'Paused', 'Archived'];

export const MESSAGE_TYPES: EmailMessageType[] = ['Initial', 'Follow-up', 'Reply'];

export const REPLY_STATUSES: EmailReplyStatus[] = [
  'Awaiting Reply',
  'Replied',
  'Bounced',
  'No Reply',
  'Unsubscribed',
];

export const SUPPRESSION_REASONS: SuppressionReason[] = [
  'Unsubscribed',
  'Objected',
  'Hard Bounce',
  'Manual Block',
];
