# Code Nexts CRM Security Specification

## 1. Data Invariants
1. Every document across all collections belongs to exactly one authenticated, email-verified user (`ownerId == request.auth.uid`).
2. `emailRegistry/{emailKey}` prevents duplicate lead emails per workspace: a document may only be created if it does not already exist, and `emailKey` must be a 64-char lowercase hex hash.
3. A `Lead` cannot be marked `consentStatus: "Valid"` unless `consentBasis` is not `"None"`, `consentEvidence` is non-empty, and `consentDate` is non-empty.
4. `EmailLog` records require `manualSendConfirmed == true` for `Initial` and `Follow-up` entries so the CRM never claims an unconfirmed send.
5. `SuppressionEntry` records are permanent: updates and client deletes are strictly forbidden.
6. `AuditLog` entries are append-only: updates and deletes are strictly forbidden.
7. Terminal follow-up statuses (`Completed`, `Cancelled - Replied`, `Cancelled - Suppressed`, `Cancelled - Manual`) cannot be reverted to `Scheduled`.
8. `createdAt` and `updatedAt` timestamps must match `request.time` on creation/update.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/leads/lead-1` -> PERMISSION_DENIED.
2. Unverified email (`email_verified: false`) create on `/leads/lead-1` -> PERMISSION_DENIED.
3. Identity spoofing: creating a Lead with `ownerId: "victim-uid"` -> PERMISSION_DENIED.
4. Cross-user PII read: user B reading user A's `/leads/lead-1` -> PERMISSION_DENIED.
5. Blanket list query without `ownerId == request.auth.uid` filter -> PERMISSION_DENIED.
6. Shadow field injection: adding `isAdmin: true` or `bypassConsent: true` to a Lead -> PERMISSION_DENIED.
7. Value poisoning: injecting a 5,000-character string into `contactName` or `leadId` -> PERMISSION_DENIED.
8. Invalid consent shortcut: creating a Lead with `consentStatus: "Valid"` and `consentBasis: "None"` -> PERMISSION_DENIED.
9. Client timestamp tampering: setting `createdAt` to a past timestamp instead of `request.time` -> PERMISSION_DENIED.
10. Modifying or deleting an immutable `AuditLog` record -> PERMISSION_DENIED.
11. Deleting a permanent `SuppressionEntry` record -> PERMISSION_DENIED.
12. Reopening a terminal `FollowUp` (`Completed` -> `Scheduled`) -> PERMISSION_DENIED.
