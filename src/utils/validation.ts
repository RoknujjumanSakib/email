import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  CONSENT_BASES,
  CONSENT_STATUSES,
  LEAD_STATUSES,
  MESSAGE_TYPES,
  REPLY_STATUSES,
  SUPPRESSION_REASONS,
} from '../types/crm';

const emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeWebsiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export const leadFormSchema = z
  .object({
    contactName: z.string().trim().min(1, 'Contact name is required.').max(120),
    businessName: z.string().trim().min(1, 'Business name is required.').max(160),
    businessWebsite: z.string().trim().max(250).default(''),
    email: z
      .string()
      .trim()
      .min(3, 'Email address is required.')
      .max(200)
      .regex(emailRegex, 'Enter a valid email address.'),
    country: z.string().trim().max(100).default(''),
    location: z.string().trim().max(120).default(''),
    industry: z.string().trim().max(100).default(''),
    leadSource: z.string().trim().max(100).default(''),
    assignedOwner: z.string().trim().max(120).default(''),
    assignedAccountId: z.string().trim().max(128).default(''),
    consentStatus: z.enum(CONSENT_STATUSES as [string, ...string[]]),
    consentBasis: z.enum(CONSENT_BASES as [string, ...string[]]),
    consentEvidence: z.string().trim().max(1000).default(''),
    consentDate: z.string().trim().max(30).default(''),
    notes: z.string().trim().max(2000).default(''),
    leadStatus: z.enum(LEAD_STATUSES as [string, ...string[]]),
    maxFollowUpsOverride: z.coerce.number().int().min(0).max(5).default(0),
  })
  .superRefine((data, ctx) => {
    if (data.businessWebsite) {
      const safe = sanitizeWebsiteUrl(data.businessWebsite);
      if (!safe) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['businessWebsite'],
          message: 'Enter a valid http(s) website URL.',
        });
      }
    }
    if (data.consentStatus === 'Valid') {
      if (data.consentBasis === 'None') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['consentBasis'],
          message: 'A documented consent basis is required before marking consent valid.',
        });
      }
      if (data.consentEvidence.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['consentEvidence'],
          message: 'Record consent evidence (how/where consent was obtained).',
        });
      }
      if (!dateRegex.test(data.consentDate.trim())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['consentDate'],
          message: 'Enter the date consent was obtained (YYYY-MM-DD).',
        });
      }
    }
  });

export const emailAccountFormSchema = z.object({
  displayName: z.string().trim().min(1, 'Account display name is required.').max(120),
  emailAddress: z
    .string()
    .trim()
    .min(3, 'Email address is required.')
    .max(200)
    .regex(emailRegex, 'Enter a valid email address.'),
  status: z.enum(ACCOUNT_STATUSES as [string, ...string[]]),
  dailySoftRefLimit: z.coerce.number().int().min(1).max(500).default(25),
  notes: z.string().trim().max(1000).default(''),
});

export const emailLogFormSchema = z
  .object({
    leadId: z.string().trim().min(1, 'Select a lead.').max(128),
    accountId: z.string().trim().min(1, 'Select an email account.').max(128),
    subject: z.string().trim().min(1, 'Subject is required.').max(250),
    sentAt: z.string().trim().min(10, 'Date and time is required.').max(40),
    messageType: z.enum(MESSAGE_TYPES as [string, ...string[]]),
    gmailThreadId: z.string().trim().max(128).default(''),
    manualSendConfirmed: z.boolean(),
    replyStatus: z.enum(REPLY_STATUSES as [string, ...string[]]),
    notes: z.string().trim().max(2000).default(''),
  })
  .superRefine((data, ctx) => {
    if (data.messageType !== 'Reply' && !data.manualSendConfirmed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['manualSendConfirmed'],
        message: 'Confirm that you manually sent this email before recording it.',
      });
    }
  });

export const followUpFormSchema = z.object({
  leadId: z.string().trim().min(1, 'Select an eligible lead.').max(128),
  accountId: z.string().trim().max(128).default(''),
  dueDate: z.string().trim().regex(dateRegex, 'Choose a valid due date (YYYY-MM-DD).'),
  subjectTemplate: z.string().trim().max(250).default(''),
  notes: z.string().trim().max(1500).default(''),
});

export const suppressionFormSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Email address is required.')
    .max(200)
    .regex(emailRegex, 'Enter a valid email address.'),
  reason: z.enum(SUPPRESSION_REASONS as [string, ...string[]]),
  notes: z.string().trim().max(1000).default(''),
});

export const settingsFormSchema = z.object({
  senderName: z.string().trim().min(1, 'Sender name is required.').max(120),
  companyName: z.string().trim().min(1, 'Company name is required.').max(150),
  companyAddress: z.string().trim().min(1, 'Business address is required.').max(300),
  contactEmail: z
    .string()
    .trim()
    .min(3, 'Contact email is required.')
    .max(200)
    .regex(emailRegex, 'Enter a valid contact email.'),
  contactPhone: z.string().trim().max(50).default(''),
  unsubscribeInstructions: z
    .string()
    .trim()
    .min(10, 'Provide clear unsubscribe instructions.')
    .max(500),
  maxFollowUps: z.coerce.number().int().min(1).max(5).default(2),
  defaultFollowUpGapDays: z.coerce.number().int().min(1).max(60).default(5),
});
