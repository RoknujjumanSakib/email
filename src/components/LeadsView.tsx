import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, ExternalLink, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import {
  bulkImportLeads,
  createLead,
  deleteLead,
  updateLead,
  type LeadInput,
} from '../firebase/crmService';
import {
  CONSENT_BASES,
  CONSENT_STATUSES,
  LEAD_STATUSES,
  type ConsentBasis,
  type ConsentStatus,
  type Lead,
  type LeadStatus,
} from '../types/crm';
import { downloadTextFile } from '../utils/csvAndPdf';
import {
  formatDateShort,
  getTodayDateStr,
  isEmailSuppressed,
  normalizeEmail,
  parseCsv,
  serializeCsv,
} from '../utils/crmLogic';
import { leadFormSchema, sanitizeWebsiteUrl } from '../utils/validation';
import { Modal } from './Modal';

const EMPTY_FORM: LeadInput = {
  contactName: '',
  businessName: '',
  businessWebsite: '',
  email: '',
  country: '',
  location: '',
  industry: '',
  leadSource: '',
  assignedOwner: '',
  assignedAccountId: '',
  consentStatus: 'Pending',
  consentBasis: 'None',
  consentEvidence: '',
  consentDate: '',
  notes: '',
  leadStatus: 'New',
  maxFollowUpsOverride: 0,
};

const CSV_EXPORT_HEADERS = [
  'contactName',
  'businessName',
  'businessWebsite',
  'email',
  'country',
  'location',
  'industry',
  'leadSource',
  'assignedOwner',
  'consentStatus',
  'consentBasis',
  'consentEvidence',
  'consentDate',
  'leadStatus',
  'followUpCount',
  'createdDate',
  'notes',
];

function consentTone(status: ConsentStatus): string {
  if (status === 'Valid') return 'text-emerald-700';
  if (status === 'Unsubscribed' || status === 'Bounced' || status === 'Withdrawn') {
    return 'text-red-700';
  }
  return 'text-amber-700';
}

export function LeadsView() {
  const { user } = useAuth();
  const { leads, emailAccounts, followUps, suppressionList, refresh, notify } = useCrm();

  const [search, setSearch] = useState('');
  const [filterConsent, setFilterConsent] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterCountry, setFilterCountry] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [form, setForm] = useState<LeadInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<{
    imported: number;
    skippedDuplicates: number;
    skippedInvalid: number;
    errors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const countries = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.country.trim()) set.add(l.country.trim());
    });
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterConsent !== 'ALL' && l.consentStatus !== filterConsent) return false;
      if (filterStatus !== 'ALL' && l.leadStatus !== filterStatus) return false;
      if (filterCountry !== 'ALL' && l.country.trim() !== filterCountry) return false;
      if (!q) return true;
      return (
        l.contactName.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q) ||
        l.emailLower.includes(q) ||
        l.industry.toLowerCase().includes(q) ||
        l.location.toLowerCase().includes(q) ||
        l.assignedOwner.toLowerCase().includes(q)
      );
    });
  }, [leads, search, filterConsent, filterStatus, filterCountry]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    emailAccounts.forEach((a) => map.set(a.id, a.displayName));
    return map;
  }, [emailAccounts]);

  const openCreate = () => {
    setEditingLead(null);
    setForm({
      ...EMPTY_FORM,
      assignedOwner: user?.displayName || '',
      assignedAccountId: emailAccounts.find((a) => a.status === 'Active')?.id || '',
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setEditingLead(lead);
    setForm({
      contactName: lead.contactName,
      businessName: lead.businessName,
      businessWebsite: lead.businessWebsite,
      email: lead.email,
      country: lead.country,
      location: lead.location,
      industry: lead.industry,
      leadSource: lead.leadSource,
      assignedOwner: lead.assignedOwner,
      assignedAccountId: lead.assignedAccountId,
      consentStatus: lead.consentStatus,
      consentBasis: lead.consentBasis,
      consentEvidence: lead.consentEvidence,
      consentDate: lead.consentDate,
      notes: lead.notes,
      leadStatus: lead.leadStatus,
      maxFollowUpsOverride: lead.maxFollowUpsOverride || 0,
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormErrors({});

    const parsed = leadFormSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrs: Record<string, string> = {};
      parsed.error.issues.forEach((iss) => {
        const key = String(iss.path[0] || 'general');
        if (!nextErrs[key]) nextErrs[key] = iss.message;
      });
      setFormErrors(nextErrs);
      return;
    }

    const emailLower = normalizeEmail(form.email);
    const duplicate = leads.find(
      (l) => l.emailLower === emailLower && l.id !== editingLead?.id
    );
    if (duplicate) {
      setFormErrors({
        email: `Duplicate email blocked: "${emailLower}" already belongs to ${duplicate.contactName}.`,
      });
      return;
    }

    if (
      form.consentStatus === 'Valid' &&
      isEmailSuppressed(emailLower, suppressionList)
    ) {
      setFormErrors({
        consentStatus:
          'This email is on the permanent suppression list and cannot be marked Valid.',
      });
      return;
    }

    setSaving(true);
    try {
      const cleanInput = parsed.data as LeadInput;
      if (editingLead) {
        await updateLead(user.uid, user.email || '', editingLead, cleanInput, followUps);
        notify(`Updated lead ${cleanInput.contactName}.`);
      } else {
        await createLead(user.uid, user.email || '', cleanInput);
        notify(`Added lead ${cleanInput.contactName}.`);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save lead.';
      if (msg.startsWith('DUPLICATE_EMAIL:')) {
        setFormErrors({ email: msg.replace('DUPLICATE_EMAIL: ', '') });
      } else {
        setFormErrors({ general: msg });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLead(user.uid, user.email || '', deleteTarget);
      notify(`Deleted lead ${deleteTarget.contactName}.`);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete lead.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const csv = serializeCsv(
      CSV_EXPORT_HEADERS,
      filteredLeads.map((l) => ({
        contactName: l.contactName,
        businessName: l.businessName,
        businessWebsite: l.businessWebsite,
        email: l.email,
        country: l.country,
        location: l.location,
        industry: l.industry,
        leadSource: l.leadSource,
        assignedOwner: l.assignedOwner,
        consentStatus: l.consentStatus,
        consentBasis: l.consentBasis,
        consentEvidence: l.consentEvidence,
        consentDate: l.consentDate,
        leadStatus: l.leadStatus,
        followUpCount: l.followUpCount,
        createdDate: l.createdDate,
        notes: l.notes,
      }))
    );
    downloadTextFile(`code-nexts-leads-${getTodayDateStr()}.csv`, csv, 'text/csv;charset=utf-8;');
    notify(`Exported ${filteredLeads.length} lead(s) to CSV.`);
  };

  const handleDownloadTemplate = () => {
    const sample = serializeCsv(
      CSV_EXPORT_HEADERS.filter((h) => h !== 'followUpCount' && h !== 'createdDate'),
      [
        {
          contactName: 'Example Contact',
          businessName: 'Example Studio LLC',
          businessWebsite: 'https://example.com',
          email: 'contact@example.com',
          country: 'USA',
          location: 'Austin, TX',
          industry: 'Software',
          leadSource: 'Website Form',
          assignedOwner: user?.displayName || 'Owner',
          consentStatus: 'Pending',
          consentBasis: 'None',
          consentEvidence: '',
          consentDate: '',
          leadStatus: 'New',
          notes: 'Provide basis, evidence, and date before changing consentStatus to Valid.',
        },
      ]
    );
    downloadTextFile('code-nexts-leads-template.csv', sample, 'text/csv;charset=utf-8;');
  };

  const handleFileSelected = async (file: File) => {
    if (!user) return;
    setImporting(true);
    setImportReport(null);
    try {
      const text = await file.text();
      const { rows } = parseCsv(text);
      if (rows.length === 0) {
        setImportReport({
          imported: 0,
          skippedDuplicates: 0,
          skippedInvalid: 0,
          errors: ['CSV file contained no data rows.'],
        });
        return;
      }

      const pick = (row: Record<string, string>, keys: string[]) => {
        for (const k of keys) {
          const match = Object.keys(row).find((rk) => rk.toLowerCase() === k.toLowerCase());
          if (match && row[match]) return row[match];
        }
        return '';
      };

      const inputs: LeadInput[] = rows.map((row) => {
        const rawConsent = pick(row, ['consentStatus', 'consent_status', 'Consent Status']);
        const rawBasis = pick(row, ['consentBasis', 'consent_basis', 'Consent Basis']);
        const rawLeadStatus = pick(row, ['leadStatus', 'lead_status', 'Lead Status']);

        return {
          contactName: pick(row, ['contactName', 'contact_name', 'Contact Name', 'name']),
          businessName: pick(row, ['businessName', 'business_name', 'Business Name', 'company']),
          businessWebsite: pick(row, ['businessWebsite', 'business_website', 'website']),
          email: pick(row, ['email', 'Email Address', 'email_address']),
          country: pick(row, ['country', 'Country']),
          location: pick(row, ['location', 'city', 'state', 'State/City']),
          industry: pick(row, ['industry', 'Industry']),
          leadSource: pick(row, ['leadSource', 'lead_source', 'source']) || 'CSV Import',
          assignedOwner: pick(row, ['assignedOwner', 'assigned_owner', 'owner']),
          assignedAccountId: '',
          consentStatus: (CONSENT_STATUSES.includes(rawConsent as ConsentStatus)
            ? rawConsent
            : 'Pending') as ConsentStatus,
          consentBasis: (CONSENT_BASES.includes(rawBasis as ConsentBasis)
            ? rawBasis
            : 'None') as ConsentBasis,
          consentEvidence: pick(row, ['consentEvidence', 'consent_evidence', 'evidence']),
          consentDate: pick(row, ['consentDate', 'consent_date']),
          notes: pick(row, ['notes', 'Notes']),
          leadStatus: (LEAD_STATUSES.includes(rawLeadStatus as LeadStatus)
            ? rawLeadStatus
            : 'New') as LeadStatus,
          maxFollowUpsOverride: 0,
        };
      });

      const existingEmails = new Set(leads.map((l) => l.emailLower));
      const report = await bulkImportLeads(user.uid, user.email || '', inputs, existingEmails);
      setImportReport(report);
      if (report.imported > 0) {
        notify(`Imported ${report.imported} lead(s). Skipped ${report.skippedDuplicates} duplicate(s).`);
        await refresh();
      }
    } catch (err) {
      setImportReport({
        imported: 0,
        skippedDuplicates: 0,
        skippedInvalid: 0,
        errors: [err instanceof Error ? err.message : 'Failed to parse CSV file.'],
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Leads</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Showing {filteredLeads.length} of {leads.length} record(s) · Duplicate emails blocked automatically
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportReport(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </button>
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
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add lead</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by contact, business, email, industry, or location..."
            aria-label="Search leads"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <select
          value={filterConsent}
          onChange={(e) => setFilterConsent(e.target.value)}
          aria-label="Filter by consent status"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All consent states</option>
          {CONSENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          aria-label="Filter by lead status"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All lead statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filterCountry}
          onChange={(e) => setFilterCountry(e.target.value)}
          aria-label="Filter by country"
          className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white"
        >
          <option value="ALL">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredLeads.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-800">
              {leads.length === 0 ? 'No leads added yet' : 'No leads match your filters'}
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              {leads.length === 0
                ? 'Add a business lead manually or import a CSV file to get started.'
                : 'Try adjusting your search or filter selections.'}
            </p>
            {leads.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E]"
              >
                Add first lead
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Contact & Business</th>
                  <th className="text-left font-medium px-4 py-3">Email & Location</th>
                  <th className="text-left font-medium px-4 py-3">Consent</th>
                  <th className="text-left font-medium px-4 py-3">Status & Source</th>
                  <th className="text-left font-medium px-4 py-3">Owner</th>
                  <th className="text-right font-medium px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => {
                  const safeSite = sanitizeWebsiteUrl(lead.businessWebsite);
                  const suppressed = isEmailSuppressed(lead.emailLower, suppressionList);
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 align-top">
                        <p className="font-medium text-slate-900">{lead.contactName}</p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          <span>{lead.businessName}</span>
                          {safeSite && (
                            <a
                              href={safeSite}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Visit ${lead.businessName} website`}
                              className="text-slate-400 hover:text-[#0F2547]"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        {lead.industry && (
                          <p className="text-[11px] text-slate-400 mt-0.5">{lead.industry}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono text-xs text-slate-800">{lead.email}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {[lead.location, lead.country].filter(Boolean).join(', ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className={`text-xs font-medium ${suppressed ? 'text-red-700' : consentTone(lead.consentStatus)}`}>
                          {suppressed ? 'Suppressed' : lead.consentStatus}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {lead.consentBasis}
                          {lead.consentDate ? ` · ${formatDateShort(lead.consentDate)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="text-xs font-medium text-slate-800">{lead.leadStatus}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {lead.leadSource || 'Unspecified'} · <span className="tabular-nums">{lead.followUpCount} follow-up(s)</span>
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="text-xs text-slate-800">{lead.assignedOwner || '—'}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {lead.assignedAccountId ? accountNameById.get(lead.assignedAccountId) || 'Mailbox' : 'No mailbox'}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(lead)}
                          aria-label={`Edit ${lead.contactName}`}
                          className="p-1.5 text-slate-500 hover:text-[#0F2547] hover:bg-slate-100 rounded-md transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(lead)}
                          aria-label={`Delete ${lead.contactName}`}
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Lead Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingLead ? 'Edit lead' : 'Add new lead'}
        subtitle="Documented consent basis, evidence, and date are required before marking a contact Valid."
        maxWidth="2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {formErrors.general && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {formErrors.general}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Contact name *
              <input
                type="text"
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {formErrors.contactName && <span className="text-red-600 text-[11px] block mt-1">{formErrors.contactName}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Business name *
              <input
                type="text"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {formErrors.businessName && <span className="text-red-600 text-[11px] block mt-1">{formErrors.businessName}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Email address *
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {formErrors.email && <span className="text-red-600 text-[11px] block mt-1">{formErrors.email}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Business website
              <input
                type="text"
                placeholder="https://example.com"
                value={form.businessWebsite}
                onChange={(e) => setForm({ ...form, businessWebsite: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {formErrors.businessWebsite && <span className="text-red-600 text-[11px] block mt-1">{formErrors.businessWebsite}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Country
              <input
                type="text"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              State or city
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Industry
              <input
                type="text"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Lead source
              <input
                type="text"
                placeholder="Website inquiry, referral, event..."
                value={form.leadSource}
                onChange={(e) => setForm({ ...form, leadSource: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Assigned owner
              <input
                type="text"
                value={form.assignedOwner}
                onChange={(e) => setForm({ ...form, assignedOwner: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Assigned mailbox (tracking only)
              <select
                value={form.assignedAccountId}
                onChange={(e) => setForm({ ...form, assignedAccountId: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
              >
                <option value="">None assigned</option>
                {emailAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.displayName} ({acc.emailAddress})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Lead status
              <select
                value={form.leadStatus}
                onChange={(e) => setForm({ ...form, leadStatus: e.target.value as LeadStatus })}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Follow-up cap override (0 = workspace default)
              <input
                type="number"
                min={0}
                max={5}
                value={form.maxFollowUpsOverride}
                onChange={(e) =>
                  setForm({ ...form, maxFollowUpsOverride: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-semibold text-[#0F2547]">Consent & compliance record</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Consent status
                <select
                  value={form.consentStatus}
                  onChange={(e) => setForm({ ...form, consentStatus: e.target.value as ConsentStatus })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  {CONSENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {formErrors.consentStatus && <span className="text-red-600 text-[11px] block mt-1">{formErrors.consentStatus}</span>}
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Consent basis
                <select
                  value={form.consentBasis}
                  onChange={(e) => setForm({ ...form, consentBasis: e.target.value as ConsentBasis })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white"
                >
                  {CONSENT_BASES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                {formErrors.consentBasis && <span className="text-red-600 text-[11px] block mt-1">{formErrors.consentBasis}</span>}
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Consent date
                <input
                  type="date"
                  value={form.consentDate}
                  onChange={(e) => setForm({ ...form, consentDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
                {formErrors.consentDate && <span className="text-red-600 text-[11px] block mt-1">{formErrors.consentDate}</span>}
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Consent evidence (how and where consent was obtained)
              <textarea
                rows={2}
                value={form.consentEvidence}
                onChange={(e) => setForm({ ...form, consentEvidence: e.target.value })}
                placeholder="e.g., Submitted website contact form ID #1024 opting in to commercial follow-up"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
              />
              {formErrors.consentEvidence && <span className="text-red-600 text-[11px] block mt-1">{formErrors.consentEvidence}</span>}
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Notes
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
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
              {saving ? 'Saving...' : editingLead ? 'Save changes' : 'Create lead'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import leads from CSV"
        subtitle="Duplicate email addresses are skipped automatically. Rows marked Valid without full consent evidence are downgraded to Pending."
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Expected columns: contactName, businessName, email, country, location, industry, consentStatus, consentBasis, consentEvidence, consentDate...</span>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="text-[#0F2547] font-medium hover:underline whitespace-nowrap ml-3"
            >
              Download template
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            disabled={importing}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileSelected(file);
            }}
            className="block w-full text-sm text-slate-700 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100"
          />

          {importing && <p className="text-xs text-slate-600">Validating and importing rows...</p>}

          {importReport && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <p className="font-semibold text-slate-900 tabular-nums">
                Imported: {importReport.imported} · Skipped duplicates: {importReport.skippedDuplicates} · Skipped invalid: {importReport.skippedInvalid}
              </p>
              {importReport.errors.length > 0 && (
                <ul className="list-disc pl-4 text-red-700 space-y-0.5 max-h-36 overflow-y-auto">
                  {importReport.errors.slice(0, 15).map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete lead"
        maxWidth="md"
      >
        <p className="text-sm text-slate-600 mb-6">
          Remove <span className="font-semibold text-slate-900">{deleteTarget?.contactName}</span> ({deleteTarget?.email}) from your leads? This action is recorded in the audit log.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmDelete()}
            disabled={deleting}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-medium hover:bg-red-800 disabled:opacity-60"
          >
            {deleting ? 'Deleting...' : 'Delete lead'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
