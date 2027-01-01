import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import type {
  AuditEntityType,
  AuditLog,
  ConsentBasis,
  ConsentStatus,
  EmailAccount,
  EmailAccountStatus,
  EmailLog,
  EmailMessageType,
  EmailReplyStatus,
  FollowUp,
  Lead,
  LeadStatus,
  SuppressionEntry,
  SuppressionReason,
  WorkspaceSettings,
} from '../types/crm';
import {
  computeEmailKey,
  generateDocId,
  getTodayDateStr,
  isSunday,
  normalizeEmail,
} from '../utils/crmLogic';
import { sanitizeWebsiteUrl } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './config';

export interface WorkspaceBundle {
  settings: WorkspaceSettings;
  leads: Lead[];
  emailAccounts: EmailAccount[];
  emailLogs: EmailLog[];
  followUps: FollowUp[];
  suppressionList: SuppressionEntry[];
  auditLogs: AuditLog[];
}

export function buildDefaultSettings(uid: string, email: string, displayName: string): WorkspaceSettings {
  return {
    ownerId: uid,
    senderName: displayName || 'Your Name',
    companyName: 'Code Nexts',
    companyAddress: 'Enter your registered business address',
    contactEmail: email || 'contact@example.com',
    contactPhone: '',
    unsubscribeInstructions:
      'If you prefer not to receive future emails from us, reply with "Unsubscribe" and we will permanently remove your address right away.',
    maxFollowUps: 2,
    defaultFollowUpGapDays: 5,
  };
}

function appendAudit(
  batch: ReturnType<typeof writeBatch>,
  uid: string,
  actorEmail: string,
  action: string,
  entityType: AuditEntityType,
  entityId: string,
  summary: string
): void {
  const auditId = generateDocId('aud');
  batch.set(doc(db, 'auditLogs', auditId), {
    ownerId: uid,
    action: action.slice(0, 80),
    entityType,
    entityId: entityId.slice(0, 128),
    summary: summary.slice(0, 500),
    actorEmail: normalizeEmail(actorEmail),
    createdAt: serverTimestamp(),
  });
}

export async function loadWorkspaceData(
  uid: string,
  email: string,
  displayName: string
): Promise<WorkspaceBundle> {
  const settingsRef = doc(db, 'workspaceSettings', uid);
  let settings: WorkspaceSettings;

  try {
    const snap = await getDoc(settingsRef);
    if (snap.exists()) {
      settings = snap.data() as WorkspaceSettings;
    } else {
      const defaults = buildDefaultSettings(uid, email, displayName);
      await setDoc(settingsRef, {
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      settings = defaults;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `workspaceSettings/${uid}`);
  }

  async function fetchCollection<T>(name: string, maxRows = 500): Promise<T[]> {
    try {
      const q = query(collection(db, name), where('ownerId', '==', uid), limit(maxRows));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, name);
    }
  }

  const [leads, emailAccounts, emailLogs, followUps, suppressionList, auditLogs] =
    await Promise.all([
      fetchCollection<Lead>('leads', 500),
      fetchCollection<EmailAccount>('emailAccounts', 100),
      fetchCollection<EmailLog>('emailLogs', 500),
      fetchCollection<FollowUp>('followUps', 500),
      fetchCollection<SuppressionEntry>('suppressionList', 500),
      fetchCollection<AuditLog>('auditLogs', 200),
    ]);

  const sortByCreatedDesc = <T extends { createdAt?: unknown; id?: string }>(items: T[]) =>
    [...items].sort((a, b) => {
      const ta = toMillis(a.createdAt);
      const tb = toMillis(b.createdAt);
      if (tb !== ta) return tb - ta;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });

  return {
    settings,
    leads: sortByCreatedDesc(leads),
    emailAccounts: sortByCreatedDesc(emailAccounts),
    emailLogs: [...emailLogs].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
    followUps: [...followUps].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    suppressionList: sortByCreatedDesc(suppressionList),
    auditLogs: sortByCreatedDesc(auditLogs),
  };
}

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export async function saveWorkspaceSettings(
  uid: string,
  actorEmail: string,
  input: Omit<WorkspaceSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `workspaceSettings/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaceSettings', uid), {
      senderName: input.senderName.trim(),
      companyName: input.companyName.trim(),
      companyAddress: input.companyAddress.trim(),
      contactEmail: normalizeEmail(input.contactEmail),
      contactPhone: input.contactPhone.trim(),
      unsubscribeInstructions: input.unsubscribeInstructions.trim(),
      maxFollowUps: Number(input.maxFollowUps),
      defaultFollowUpGapDays: Number(input.defaultFollowUpGapDays),
      updatedAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'SETTINGS_UPDATED',
      'Settings',
      uid,
      `Updated compliance settings (max follow-ups: ${input.maxFollowUps}, gap: ${input.defaultFollowUpGapDays} business days).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface LeadInput {
  contactName: string;
  businessName: string;
  businessWebsite: string;
  email: string;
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
  maxFollowUpsOverride: number;
}

export async function createLead(
  uid: string,
  actorEmail: string,
  input: LeadInput
): Promise<Lead> {
  const emailLower = normalizeEmail(input.email);
  const emailKey = await computeEmailKey(uid, emailLower);
  const registryRef = doc(db, 'emailRegistry', emailKey);

  try {
    const existingReg = await getDoc(registryRef);
    if (existingReg.exists()) {
      throw new Error(`DUPLICATE_EMAIL: A lead with email "${emailLower}" already exists.`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DUPLICATE_EMAIL:')) throw error;
    handleFirestoreError(error, OperationType.GET, `emailRegistry/${emailKey}`);
  }

  const leadId = generateDocId('lead');
  const createdDate = getTodayDateStr();
  const payload = {
    ownerId: uid,
    contactName: input.contactName.trim(),
    businessName: input.businessName.trim(),
    businessWebsite: sanitizeWebsiteUrl(input.businessWebsite),
    email: input.email.trim(),
    emailLower,
    emailKey,
    country: input.country.trim(),
    location: input.location.trim(),
    industry: input.industry.trim(),
    leadSource: input.leadSource.trim(),
    assignedOwner: input.assignedOwner.trim(),
    assignedAccountId: input.assignedAccountId.trim(),
    consentStatus: input.consentStatus,
    consentBasis: input.consentBasis,
    consentEvidence: input.consentEvidence.trim(),
    consentDate: input.consentDate.trim(),
    notes: input.notes.trim(),
    leadStatus: input.leadStatus,
    followUpCount: 0,
    maxFollowUpsOverride: Number(input.maxFollowUpsOverride) || 0,
    createdDate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'leads', leadId), payload);
    batch.set(registryRef, {
      ownerId: uid,
      emailLower,
      leadId,
      createdAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'LEAD_CREATED',
      'Lead',
      leadId,
      `Added lead ${payload.contactName} (${payload.businessName}, ${emailLower}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leads/${leadId}`);
  }

  return {
    id: leadId,
    ...payload,
  };
}

export async function updateLead(
  uid: string,
  actorEmail: string,
  existingLead: Lead,
  input: LeadInput,
  scheduledFollowUps: FollowUp[]
): Promise<void> {
  const newEmailLower = normalizeEmail(input.email);
  const newEmailKey = await computeEmailKey(uid, newEmailLower);
  const emailChanged = newEmailKey !== existingLead.emailKey;

  if (emailChanged) {
    const newRegSnap = await getDoc(doc(db, 'emailRegistry', newEmailKey));
    if (newRegSnap.exists()) {
      throw new Error(`DUPLICATE_EMAIL: A lead with email "${newEmailLower}" already exists.`);
    }
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'leads', existingLead.id), {
      contactName: input.contactName.trim(),
      businessName: input.businessName.trim(),
      businessWebsite: sanitizeWebsiteUrl(input.businessWebsite),
      email: input.email.trim(),
      emailLower: newEmailLower,
      emailKey: newEmailKey,
      country: input.country.trim(),
      location: input.location.trim(),
      industry: input.industry.trim(),
      leadSource: input.leadSource.trim(),
      assignedOwner: input.assignedOwner.trim(),
      assignedAccountId: input.assignedAccountId.trim(),
      consentStatus: input.consentStatus,
      consentBasis: input.consentBasis,
      consentEvidence: input.consentEvidence.trim(),
      consentDate: input.consentDate.trim(),
      notes: input.notes.trim(),
      leadStatus: input.leadStatus,
      maxFollowUpsOverride: Number(input.maxFollowUpsOverride) || 0,
      updatedAt: serverTimestamp(),
    });

    if (emailChanged) {
      batch.delete(doc(db, 'emailRegistry', existingLead.emailKey));
      batch.set(doc(db, 'emailRegistry', newEmailKey), {
        ownerId: uid,
        emailLower: newEmailLower,
        leadId: existingLead.id,
        createdAt: serverTimestamp(),
      });
    }

    // If consent revoked or lead replied, cancel all future scheduled follow-ups immediately
    const shouldCancelForSuppression = ['Withdrawn', 'Unsubscribed', 'Bounced'].includes(
      input.consentStatus
    );
    const shouldCancelForReply = input.leadStatus === 'Replied';
    if (shouldCancelForSuppression || shouldCancelForReply) {
      const targetStatus = shouldCancelForSuppression
        ? 'Cancelled - Suppressed'
        : 'Cancelled - Replied';
      scheduledFollowUps
        .filter((f) => f.leadId === existingLead.id && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: targetStatus,
            updatedAt: serverTimestamp(),
          });
        });
    }

    if (input.consentStatus === 'Unsubscribed' || input.consentStatus === 'Bounced') {
      const supId = await computeEmailKey(uid, newEmailLower);
      const supRef = doc(db, 'suppressionList', supId);
      const supSnap = await getDoc(supRef);
      if (!supSnap.exists()) {
        batch.set(supRef, {
          ownerId: uid,
          email: input.email.trim(),
          emailLower: newEmailLower,
          leadId: existingLead.id,
          reason: input.consentStatus === 'Bounced' ? 'Hard Bounce' : 'Unsubscribed',
          notes: `Automatically suppressed when lead consent status changed to ${input.consentStatus}.`,
          suppressedDate: getTodayDateStr(),
          createdAt: serverTimestamp(),
        });
      }
    }

    appendAudit(
      batch,
      uid,
      actorEmail,
      'LEAD_UPDATED',
      'Lead',
      existingLead.id,
      `Updated lead ${input.contactName} (${newEmailLower}). Status: ${input.leadStatus}, Consent: ${input.consentStatus}.`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `leads/${existingLead.id}`);
  }
}

export async function deleteLead(
  uid: string,
  actorEmail: string,
  lead: Lead
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'leads', lead.id));
    batch.delete(doc(db, 'emailRegistry', lead.emailKey));
    appendAudit(
      batch,
      uid,
      actorEmail,
      'LEAD_DELETED',
      'Lead',
      lead.id,
      `Deleted lead ${lead.contactName} (${lead.emailLower}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `leads/${lead.id}`);
  }
}

export interface CsvImportSummary {
  imported: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  errors: string[];
}

export async function bulkImportLeads(
  uid: string,
  actorEmail: string,
  inputs: LeadInput[],
  existingEmailsLower: Set<string>
): Promise<CsvImportSummary> {
  let imported = 0;
  let skippedDuplicates = 0;
  let skippedInvalid = 0;
  const errors: string[] = [];
  const seen = new Set(existingEmailsLower);
  const createdDate = getTodayDateStr();

  const validPayloads: Array<{ leadId: string; emailKey: string; emailLower: string; data: Record<string, unknown> }> = [];

  for (let i = 0; i < inputs.length; i += 1) {
    const item = inputs[i];
    const emailLower = normalizeEmail(item.email);
    if (!emailLower || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLower)) {
      skippedInvalid += 1;
      errors.push(`Row ${i + 2}: Invalid email "${item.email}".`);
      continue;
    }
    if (seen.has(emailLower)) {
      skippedDuplicates += 1;
      continue;
    }
    if (!item.contactName.trim() || !item.businessName.trim()) {
      skippedInvalid += 1;
      errors.push(`Row ${i + 2}: Missing contact or business name.`);
      continue;
    }

    let consentStatus = item.consentStatus;
    let consentBasis = item.consentBasis;
    let consentEvidence = item.consentEvidence.trim();
    let consentDate = item.consentDate.trim();
    // Enforce compliance rule: never import a contact as Valid consent without full evidence
    if (
      consentStatus === 'Valid' &&
      (consentBasis === 'None' || consentEvidence.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(consentDate))
    ) {
      consentStatus = 'Pending';
    }

    seen.add(emailLower);
    const emailKey = await computeEmailKey(uid, emailLower);
    const leadId = generateDocId('lead');

    validPayloads.push({
      leadId,
      emailKey,
      emailLower,
      data: {
        ownerId: uid,
        contactName: item.contactName.trim().slice(0, 120),
        businessName: item.businessName.trim().slice(0, 160),
        businessWebsite: sanitizeWebsiteUrl(item.businessWebsite).slice(0, 250),
        email: item.email.trim().slice(0, 200),
        emailLower,
        emailKey,
        country: item.country.trim().slice(0, 100),
        location: item.location.trim().slice(0, 120),
        industry: item.industry.trim().slice(0, 100),
        leadSource: item.leadSource.trim().slice(0, 100) || 'CSV Import',
        assignedOwner: item.assignedOwner.trim().slice(0, 120),
        assignedAccountId: item.assignedAccountId.trim().slice(0, 128),
        consentStatus,
        consentBasis,
        consentEvidence: consentEvidence.slice(0, 1000),
        consentDate: consentDate.slice(0, 30),
        notes: item.notes.trim().slice(0, 2000),
        leadStatus: item.leadStatus || 'New',
        followUpCount: 0,
        maxFollowUpsOverride: 0,
        createdDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  // Commit in chunks of 100 leads (200 ops + 1 audit op <= 500 batch limit)
  const chunkSize = 100;
  for (let i = 0; i < validPayloads.length; i += chunkSize) {
    const chunk = validPayloads.slice(i, i + chunkSize);
    try {
      const batch = writeBatch(db);
      chunk.forEach((p) => {
        batch.set(doc(db, 'leads', p.leadId), p.data);
        batch.set(doc(db, 'emailRegistry', p.emailKey), {
          ownerId: uid,
          emailLower: p.emailLower,
          leadId: p.leadId,
          createdAt: serverTimestamp(),
        });
      });
      appendAudit(
        batch,
        uid,
        actorEmail,
        'LEADS_CSV_IMPORT',
        'Lead',
        `batch_${Date.now().toString(36)}`,
        `Imported ${chunk.length} lead(s) from CSV (skipped ${skippedDuplicates} duplicates, ${skippedInvalid} invalid).`
      );
      await batch.commit();
      imported += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'leads');
    }
  }

  return { imported, skippedDuplicates, skippedInvalid, errors };
}

export async function createEmailAccount(
  uid: string,
  actorEmail: string,
  input: {
    displayName: string;
    emailAddress: string;
    status: EmailAccountStatus;
    dailySoftRefLimit: number;
    notes: string;
  }
): Promise<void> {
  const accountId = generateDocId('acc');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'emailAccounts', accountId), {
      ownerId: uid,
      displayName: input.displayName.trim(),
      emailAddress: normalizeEmail(input.emailAddress),
      status: input.status,
      dailySoftRefLimit: Number(input.dailySoftRefLimit),
      notes: input.notes.trim(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'ACCOUNT_CREATED',
      'EmailAccount',
      accountId,
      `Registered mailbox for tracking: ${input.displayName} (${normalizeEmail(input.emailAddress)}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `emailAccounts/${accountId}`);
  }
}

export async function updateEmailAccount(
  uid: string,
  actorEmail: string,
  accountId: string,
  input: {
    displayName: string;
    emailAddress: string;
    status: EmailAccountStatus;
    dailySoftRefLimit: number;
    notes: string;
  }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'emailAccounts', accountId), {
      displayName: input.displayName.trim(),
      emailAddress: normalizeEmail(input.emailAddress),
      status: input.status,
      dailySoftRefLimit: Number(input.dailySoftRefLimit),
      notes: input.notes.trim(),
      updatedAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'ACCOUNT_UPDATED',
      'EmailAccount',
      accountId,
      `Updated mailbox ${input.displayName} (status: ${input.status}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `emailAccounts/${accountId}`);
  }
}

export async function deleteEmailAccount(
  uid: string,
  actorEmail: string,
  account: EmailAccount
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'emailAccounts', account.id));
    appendAudit(
      batch,
      uid,
      actorEmail,
      'ACCOUNT_DELETED',
      'EmailAccount',
      account.id,
      `Removed mailbox ${account.displayName} (${account.emailAddress}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `emailAccounts/${account.id}`);
  }
}

export async function recordEmailLog(
  uid: string,
  actorEmail: string,
  lead: Lead,
  account: EmailAccount,
  input: {
    subject: string;
    sentAt: string;
    messageType: EmailMessageType;
    gmailThreadId: string;
    manualSendConfirmed: boolean;
    replyStatus: EmailReplyStatus;
    notes: string;
  },
  scheduledFollowUps: FollowUp[]
): Promise<void> {
  const logId = generateDocId('log');
  const sentDate = input.sentAt.slice(0, 10);
  const supId = await computeEmailKey(uid, lead.emailLower);
  const supSnap =
    input.replyStatus === 'Unsubscribed' || input.replyStatus === 'Bounced'
      ? await getDoc(doc(db, 'suppressionList', supId))
      : null;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'emailLogs', logId), {
      ownerId: uid,
      leadId: lead.id,
      leadName: `${lead.contactName} (${lead.businessName})`.slice(0, 160),
      leadEmail: lead.emailLower,
      accountId: account.id,
      accountEmail: account.emailAddress,
      subject: input.subject.trim(),
      sentAt: input.sentAt.trim(),
      sentDate,
      messageType: input.messageType,
      gmailThreadId: input.gmailThreadId.trim(),
      manualSendConfirmed: input.manualSendConfirmed,
      replyStatus: input.replyStatus,
      notes: input.notes.trim(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const leadRef = doc(db, 'leads', lead.id);
    const isReplyEvent = input.messageType === 'Reply' || input.replyStatus === 'Replied';
    const isSuppressEvent = input.replyStatus === 'Unsubscribed' || input.replyStatus === 'Bounced';

    if (isSuppressEvent) {
      batch.update(leadRef, {
        consentStatus: input.replyStatus === 'Bounced' ? 'Bounced' : 'Unsubscribed',
        updatedAt: serverTimestamp(),
      });
      if (!supSnap?.exists()) {
        batch.set(doc(db, 'suppressionList', supId), {
          ownerId: uid,
          email: lead.email,
          emailLower: lead.emailLower,
          leadId: lead.id,
          reason: input.replyStatus === 'Bounced' ? 'Hard Bounce' : 'Unsubscribed',
          notes: `Logged from email activity: "${input.subject}".`,
          suppressedDate: getTodayDateStr(),
          createdAt: serverTimestamp(),
        });
      }
      scheduledFollowUps
        .filter((f) => f.leadId === lead.id && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: 'Cancelled - Suppressed',
            updatedAt: serverTimestamp(),
          });
        });
    } else if (isReplyEvent) {
      batch.update(leadRef, {
        leadStatus: lead.leadStatus === 'Converted' ? 'Converted' : 'Replied',
        updatedAt: serverTimestamp(),
      });
      scheduledFollowUps
        .filter((f) => f.leadId === lead.id && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: 'Cancelled - Replied',
            updatedAt: serverTimestamp(),
          });
        });
    } else if (input.messageType === 'Follow-up') {
      batch.update(leadRef, {
        leadStatus: lead.leadStatus === 'New' || lead.leadStatus === 'Qualified' ? 'Contacted' : lead.leadStatus,
        followUpCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else if (input.messageType === 'Initial') {
      batch.update(leadRef, {
        leadStatus: lead.leadStatus === 'New' || lead.leadStatus === 'Qualified' ? 'Contacted' : lead.leadStatus,
        updatedAt: serverTimestamp(),
      });
    }

    appendAudit(
      batch,
      uid,
      actorEmail,
      'EMAIL_LOGGED',
      'EmailLog',
      logId,
      `Logged ${input.messageType} for ${lead.emailLower} via ${account.emailAddress} (${input.replyStatus}).`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `emailLogs/${logId}`);
  }
}

export async function updateEmailLogStatus(
  uid: string,
  actorEmail: string,
  log: EmailLog,
  newReplyStatus: EmailReplyStatus,
  gmailThreadId: string,
  notes: string,
  lead: Lead | undefined,
  scheduledFollowUps: FollowUp[]
): Promise<void> {
  const emailLower = normalizeEmail(log.leadEmail);
  const supId = await computeEmailKey(uid, emailLower);
  const supSnap =
    newReplyStatus === 'Unsubscribed' || newReplyStatus === 'Bounced'
      ? await getDoc(doc(db, 'suppressionList', supId))
      : null;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'emailLogs', log.id), {
      replyStatus: newReplyStatus,
      gmailThreadId: gmailThreadId.trim(),
      notes: notes.trim(),
      updatedAt: serverTimestamp(),
    });

    if (newReplyStatus === 'Replied') {
      if (lead) {
        batch.update(doc(db, 'leads', lead.id), {
          leadStatus: lead.leadStatus === 'Converted' ? 'Converted' : 'Replied',
          updatedAt: serverTimestamp(),
        });
      }
      scheduledFollowUps
        .filter((f) => f.leadId === log.leadId && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: 'Cancelled - Replied',
            updatedAt: serverTimestamp(),
          });
        });
    } else if (newReplyStatus === 'Unsubscribed' || newReplyStatus === 'Bounced') {
      if (lead) {
        batch.update(doc(db, 'leads', lead.id), {
          consentStatus: newReplyStatus === 'Bounced' ? 'Bounced' : 'Unsubscribed',
          updatedAt: serverTimestamp(),
        });
      }
      if (!supSnap?.exists()) {
        batch.set(doc(db, 'suppressionList', supId), {
          ownerId: uid,
          email: log.leadEmail,
          emailLower,
          leadId: log.leadId,
          reason: newReplyStatus === 'Bounced' ? 'Hard Bounce' : 'Unsubscribed',
          notes: `Updated email activity "${log.subject}" to ${newReplyStatus}.`,
          suppressedDate: getTodayDateStr(),
          createdAt: serverTimestamp(),
        });
      }
      scheduledFollowUps
        .filter((f) => f.leadId === log.leadId && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: 'Cancelled - Suppressed',
            updatedAt: serverTimestamp(),
          });
        });
    }

    appendAudit(
      batch,
      uid,
      actorEmail,
      'EMAIL_STATUS_UPDATED',
      'EmailLog',
      log.id,
      `Updated email status for ${emailLower} to ${newReplyStatus}.`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `emailLogs/${log.id}`);
  }
}

export async function scheduleFollowUp(
  uid: string,
  actorEmail: string,
  lead: Lead,
  input: {
    accountId: string;
    dueDate: string;
    sequenceNumber: number;
    subjectTemplate: string;
    notes: string;
  }
): Promise<void> {
  if (isSunday(input.dueDate)) {
    throw new Error('Sunday is a non-working day. Choose Monday through Saturday.');
  }
  const followUpId = generateDocId('fu');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'followUps', followUpId), {
      ownerId: uid,
      leadId: lead.id,
      leadName: lead.contactName,
      businessName: lead.businessName,
      leadEmail: lead.emailLower,
      accountId: input.accountId || lead.assignedAccountId || '',
      dueDate: input.dueDate,
      sequenceNumber: Number(input.sequenceNumber),
      status: 'Scheduled',
      subjectTemplate: input.subjectTemplate.trim(),
      notes: input.notes.trim(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'FOLLOWUP_SCHEDULED',
      'FollowUp',
      followUpId,
      `Scheduled follow-up #${input.sequenceNumber} for ${lead.emailLower} on ${input.dueDate}.`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `followUps/${followUpId}`);
  }
}

export async function rescheduleFollowUp(
  uid: string,
  actorEmail: string,
  followUp: FollowUp,
  newDueDate: string,
  notes?: string
): Promise<void> {
  if (isSunday(newDueDate)) {
    throw new Error('Sunday is a non-working day. Choose Monday through Saturday.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'followUps', followUp.id), {
      dueDate: newDueDate,
      notes: notes !== undefined ? notes.trim() : followUp.notes,
      updatedAt: serverTimestamp(),
    });
    appendAudit(
      batch,
      uid,
      actorEmail,
      'FOLLOWUP_RESCHEDULED',
      'FollowUp',
      followUp.id,
      `Rescheduled follow-up for ${followUp.leadEmail} from ${followUp.dueDate} to ${newDueDate}.`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `followUps/${followUp.id}`);
  }
}

export async function finishFollowUp(
  uid: string,
  actorEmail: string,
  followUp: FollowUp,
  outcome: 'Completed' | 'Cancelled - Replied' | 'Cancelled - Suppressed' | 'Cancelled - Manual',
  lead: Lead | undefined,
  allScheduledFollowUps: FollowUp[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'followUps', followUp.id), {
      status: outcome,
      updatedAt: serverTimestamp(),
    });

    if (outcome === 'Completed' && lead) {
      batch.update(doc(db, 'leads', lead.id), {
        followUpCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else if (outcome === 'Cancelled - Replied') {
      if (lead) {
        batch.update(doc(db, 'leads', lead.id), {
          leadStatus: lead.leadStatus === 'Converted' ? 'Converted' : 'Replied',
          updatedAt: serverTimestamp(),
        });
      }
      allScheduledFollowUps
        .filter((f) => f.leadId === followUp.leadId && f.id !== followUp.id && f.status === 'Scheduled')
        .forEach((f) => {
          batch.update(doc(db, 'followUps', f.id), {
            status: 'Cancelled - Replied',
            updatedAt: serverTimestamp(),
          });
        });
    }

    appendAudit(
      batch,
      uid,
      actorEmail,
      'FOLLOWUP_CLOSED',
      'FollowUp',
      followUp.id,
      `Marked follow-up #${followUp.sequenceNumber} for ${followUp.leadEmail} as "${outcome}".`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `followUps/${followUp.id}`);
  }
}

export async function addSuppressionEntry(
  uid: string,
  actorEmail: string,
  email: string,
  reason: SuppressionReason,
  notes: string,
  leads: Lead[],
  scheduledFollowUps: FollowUp[]
): Promise<void> {
  const emailLower = normalizeEmail(email);
  const supId = await computeEmailKey(uid, emailLower);
  const supRef = doc(db, 'suppressionList', supId);
  const existingSnap = await getDoc(supRef);
  if (existingSnap.exists()) {
    throw new Error(`"${emailLower}" is already on the permanent suppression list.`);
  }

  const matchedLead = leads.find((l) => l.emailLower === emailLower);

  try {
    const batch = writeBatch(db);
    batch.set(supRef, {
      ownerId: uid,
      email: email.trim(),
      emailLower,
      leadId: matchedLead?.id || '',
      reason,
      notes: notes.trim(),
      suppressedDate: getTodayDateStr(),
      createdAt: serverTimestamp(),
    });

    if (matchedLead) {
      batch.update(doc(db, 'leads', matchedLead.id), {
        consentStatus: reason === 'Hard Bounce' ? 'Bounced' : 'Unsubscribed',
        updatedAt: serverTimestamp(),
      });
    }

    scheduledFollowUps
      .filter((f) => normalizeEmail(f.leadEmail) === emailLower && f.status === 'Scheduled')
      .forEach((f) => {
        batch.update(doc(db, 'followUps', f.id), {
          status: 'Cancelled - Suppressed',
          updatedAt: serverTimestamp(),
        });
      });

    appendAudit(
      batch,
      uid,
      actorEmail,
      'EMAIL_SUPPRESSED',
      'Suppression',
      supId,
      `Permanently suppressed ${emailLower} (${reason}). Cancelled scheduled follow-ups.`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `suppressionList/${supId}`);
  }
}

export async function logBackupExport(uid: string, actorEmail: string, summary: string): Promise<void> {
  const auditId = generateDocId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', auditId), {
      ownerId: uid,
      action: 'BACKUP_EXPORTED',
      entityType: 'Backup',
      entityId: `backup_${getTodayDateStr()}`,
      summary: summary.slice(0, 500),
      actorEmail: normalizeEmail(actorEmail),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${auditId}`);
  }
}
