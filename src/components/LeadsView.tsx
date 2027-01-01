import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react';
import type {
  ContactType,
  CurrencyCode,
  Lead,
  LeadDraft,
  LeadSource,
  LeadStage,
  Organization,
  Property,
  VisitorConversation,
  WebsiteBotConfig,
} from '../types/domain';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';
import { downloadLeadsCsv, downloadLeadsPdf } from '../lib/reportExport';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Select,
  SlideOverDrawer,
  Textarea,
} from './ui';

interface LeadsViewProps {
  organization: Organization;
  leads: Lead[];
  properties: Property[];
  bots: WebsiteBotConfig[];
  conversations?: VisitorConversation[];
  currency: CurrencyCode;
  openAddSignal: number;
  onAddLead: (draft: LeadDraft) => Promise<Lead>;
  onUpdateLead: (id: string, patch: Partial<LeadDraft>) => Promise<void>;
  onDeleteLead: (id: string) => Promise<void>;
  onSyncWidgetLeads: () => Promise<number>;
  onNotifyExport?: (msg: string) => void;
}

const LEAD_STAGES: LeadStage[] = ['New', 'Contacted', 'Viewing Scheduled', 'Offer Made', 'Won', 'Lost'];
const CONTACT_TYPES: ContactType[] = ['Buyer', 'Seller', 'Investor', 'Tenant'];
const LEAD_SOURCES: LeadSource[] = ['Website Bot', 'Direct Inquiry', 'Referral', 'AI Chat', 'Portal'];

const EMPTY_LEAD: LeadDraft = {
  name: '',
  email: '',
  phone: '',
  contactType: 'Buyer',
  stage: 'New',
  source: 'Direct Inquiry',
  propertyId: '',
  propertyName: '',
  budget: 0,
  notes: '',
  preferredDate: '',
  assignedTo: 'Unassigned',
};

function stageColor(stage: LeadStage): string {
  if (stage === 'Won') return 'text-[#0F766E] font-medium';
  if (stage === 'Offer Made' || stage === 'Viewing Scheduled') return 'text-[#1E3A8A] font-medium';
  if (stage === 'Lost') return 'text-[#86909C]';
  if (stage === 'New') return 'text-[#B45309] font-medium';
  return 'text-[#111318] font-medium';
}

export const LeadsView: React.FC<LeadsViewProps> = ({
  organization,
  leads,
  properties,
  bots,
  conversations = [],
  currency,
  openAddSignal,
  onAddLead,
  onUpdateLead,
  onDeleteLead,
  onSyncWidgetLeads,
  onNotifyExport,
}) => {
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<LeadStage | 'All'>('All');
  const [typeFilter, setTypeFilter] = useState<ContactType | 'All'>('All');
  const [botFilter, setBotFilter] = useState<string>('All');
  const [syncing, setSyncing] = useState(false);

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editAssigned, setEditAssigned] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<LeadDraft>(EMPTY_LEAD);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const lastSignalRef = React.useRef(openAddSignal);
  React.useEffect(() => {
    if (openAddSignal !== lastSignalRef.current) {
      lastSignalRef.current = openAddSignal;
      setDraft(EMPTY_LEAD);
      setError('');
      setFormOpen(true);
    }
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (stageFilter !== 'All' && l.stage !== stageFilter) return false;
      if (typeFilter !== 'All' && l.contactType !== typeFilter) return false;
      if (botFilter !== 'All' && (l.widgetId || '') !== botFilter) return false;
      if (!q) return true;
      return [l.name, l.email, l.phone, l.propertyName, l.source, l.botName || '', l.notes]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [leads, search, stageFilter, typeFilter, botFilter]);

  const counts = useMemo(() => {
    const active = leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost').length;
    const fromBot = leads.filter((l) => l.source === 'Website Bot').length;
    const scheduled = leads.filter((l) => l.stage === 'Viewing Scheduled').length;
    const pipelineValue = leads
      .filter((l) => l.stage !== 'Lost')
      .reduce((sum, l) => sum + Math.max(0, l.budget), 0);
    return { active, fromBot, scheduled, pipelineValue };
  }, [leads]);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId]
  );

  const linkedConversation = useMemo(() => {
    if (!selectedLead) return null;
    const emailLower = (selectedLead.email || '').trim().toLowerCase();
    const propLower = (selectedLead.propertyName || '').trim().toLowerCase();
    return (
      conversations.find((c) => {
        if (emailLower && c.visitorEmail?.toLowerCase() === emailLower) return true;
        if (selectedLead.widgetId && c.widgetId === selectedLead.widgetId && propLower) {
          return c.messages.some((m) => m.content.toLowerCase().includes(propLower));
        }
        return false;
      }) ||
      (selectedLead.widgetId
        ? conversations.find((c) => c.widgetId === selectedLead.widgetId) ?? null
        : null)
    );
  }, [selectedLead, conversations]);

  function openLeadDrawer(lead: Lead) {
    setSelectedLeadId(lead.id);
    setEditNotes(lead.notes || '');
    setEditDate(lead.preferredDate || '');
    setEditAssigned(lead.assignedTo || 'Owner');
  }

  async function handleSaveLeadFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLead) return;
    setSavingDetail(true);
    try {
      await onUpdateLead(selectedLead.id, {
        notes: editNotes.trim(),
        preferredDate: editDate.trim(),
        assignedTo: editAssigned.trim() || 'Owner',
      });
      setSelectedLeadId(null);
    } finally {
      setSavingDetail(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteLead(deleteTarget.id);
      if (selectedLeadId === deleteTarget.id) setSelectedLeadId(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      await onSyncWidgetLeads();
    } finally {
      setSyncing(false);
    }
  }

  function handleExport(fmt: 'csv' | 'pdf') {
    const scope =
      [
        stageFilter !== 'All' ? `Stage: ${stageFilter}` : '',
        typeFilter !== 'All' ? `Type: ${typeFilter}` : '',
        botFilter !== 'All' ? `Bot: ${botFilter}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'All captured leads';
    const file =
      fmt === 'csv'
        ? downloadLeadsCsv({ organization, leads: filtered, filterSummary: scope })
        : downloadLeadsPdf({ organization, leads: filtered, filterSummary: scope });
    onNotifyExport?.(`Downloaded ${file}`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) {
      setError('Contact name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const prop = properties.find((p) => p.id === draft.propertyId);
      await onAddLead({
        ...draft,
        name: draft.name.trim(),
        email: draft.email.trim(),
        propertyName: prop?.name ?? '',
      });
      setFormOpen(false);
      setDraft(EMPTY_LEAD);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save lead.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Core Workspace"
        title="Leads"
        description="Manage prospective buyers, sellers, and website concierge inquiries through viewing and closing stages."
        nextStep="Click any contact row to add follow-up notes, adjust stage, or review linked AI chat transcripts."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              }
              onClick={handleSync}
              disabled={syncing}
            >
              Sync inquiries
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />}
              aria-label="Export Leads CSV"
              onClick={() => handleExport('csv')}
            >
              CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
              aria-label="Export Leads PDF"
              onClick={() => handleExport('pdf')}
            >
              PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                setDraft(EMPTY_LEAD);
                setError('');
                setFormOpen(true);
              }}
            >
              Add lead
            </Button>
          </>
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Lead pipeline metrics">
        <KpiCard label="Active leads" value={counts.active} detail={`${leads.length} total contacts`} />
        <KpiCard label="From Website Bot" value={counts.fromBot} detail="Captured automatically" />
        <KpiCard label="Viewings scheduled" value={counts.scheduled} detail="Upcoming property tours" />
        <KpiCard
          label="Estimated budget pool"
          value={formatCurrency(counts.pipelineValue, currency)}
          detail="Excluding lost leads"
        />
      </section>

      {/* Filter Toolbar */}
      <section className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="leads-search" className="sr-only">
            Search leads
          </label>
          <Input
            id="leads-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search buyers, emails, chatbot, or listings..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter leads by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as LeadStage | 'All')}
            className="w-auto min-w-[142px] pr-8 text-xs font-medium"
          >
            <option value="All">All stages</option>
            {LEAD_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter leads by contact type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as ContactType | 'All')}
            className="w-auto min-w-[128px] pr-8 text-xs font-medium"
          >
            <option value="All">All types</option>
            {CONTACT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>

          {bots.length > 0 && (
            <Select
              aria-label="Filter leads by chatbot"
              value={botFilter}
              onChange={(e) => setBotFilter(e.target.value)}
              className="w-auto min-w-[152px] pr-8 text-xs font-medium"
            >
              <option value="All">All chatbots</option>
              {bots.map((b) => (
                <option key={b.widgetId} value={b.widgetId}>
                  {b.botName}
                </option>
              ))}
            </Select>
          )}
        </div>
      </section>

      {/* Responsive Content: Mobile Cards + Desktop Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<UserPlus className="w-5 h-5" aria-hidden="true" />}
          title="No matching leads"
          description='Add a buyer or seller inquiry, ask AI Assistant ("Add lead Maya Patel for Harbor Loft"), or sync captured inquiries from your website assistant.'
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setDraft(EMPTY_LEAD);
                setError('');
                setFormOpen(true);
              }}
            >
              Add first lead
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <section className="md:hidden space-y-3" aria-label="Leads list">
            {filtered.map((lead) => (
              <Card key={lead.id} padding="sm" className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openLeadDrawer(lead)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-[#111318] truncate">{lead.name}</div>
                    <div className="text-xs text-[#6E7785] truncate">
                      {lead.contactType} · {lead.source}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(lead)}
                    aria-label={`Delete lead ${lead.name}`}
                    className="p-1.5 text-[#6E7785] hover:text-[#DC2626] rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-[#F0F2F5]">
                  <span className="text-[#4E5663] truncate">{lead.propertyName || 'General inquiry'}</span>
                  <span className="font-mono font-medium text-[#111318] tabular-nums">
                    {lead.budget > 0 ? formatCurrency(lead.budget, currency) : '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label={`Stage for ${lead.name}`}
                    value={lead.stage}
                    onChange={(e) => onUpdateLead(lead.id, { stage: e.target.value as LeadStage })}
                    className={`text-xs bg-[#F8F9FB] border border-[#E4E7EB] rounded-lg px-2.5 py-1.5 ${stageColor(
                      lead.stage
                    )}`}
                  >
                    {LEAD_STAGES.map((s) => (
                      <option key={s} value={s} className="text-[#111318]">
                        {s}
                      </option>
                    ))}
                  </select>
                  <Button variant="secondary" size="sm" onClick={() => openLeadDrawer(lead)}>
                    Follow up
                  </Button>
                </div>
              </Card>
            ))}
          </section>

          {/* Desktop Data Table */}
          <Card padding="none" className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785] bg-[#FAFAFB]">
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Type · Source</th>
                  <th className="py-3 px-4">Chatbot</th>
                  <th className="py-3 px-4">Property</th>
                  <th className="py-3 px-4">Budget</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F5] text-sm">
                {filtered.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[#F8F9FB] transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => openLeadDrawer(lead)}
                        className="text-left group"
                      >
                        <div className="font-medium text-[#111318] group-hover:text-[#0F766E] transition-colors">
                          {lead.name}
                        </div>
                        <div className="text-xs text-[#6E7785]">
                          {lead.email || 'No email'}
                          {lead.phone ? ` · ${lead.phone}` : ''}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4E5663]">
                      <span className="font-medium text-[#111318]">{lead.contactType}</span>
                      <span className="mx-1.5 text-[#CBD2DB]">·</span>
                      <span>{lead.source}</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4E5663]">
                      {lead.botName ? (
                        <span className="font-medium text-[#111318]">{lead.botName}</span>
                      ) : lead.source === 'Website Bot' ? (
                        <span>Website Assistant</span>
                      ) : (
                        <span className="text-[#98A2B3]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4E5663]">
                      <div>{lead.propertyName || 'General inquiry'}</div>
                      {lead.preferredDate && (
                        <div className="text-[11px] text-[#6E7785] tabular-nums">
                          Viewing: {lead.preferredDate}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#111318] tabular-nums">
                      {lead.budget > 0 ? formatCurrency(lead.budget, currency) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Stage for ${lead.name}`}
                        value={lead.stage}
                        onChange={(e) => onUpdateLead(lead.id, { stage: e.target.value as LeadStage })}
                        className={`text-xs bg-white border border-[#E4E7EB] rounded-lg px-2 py-1 focus:outline-none focus:border-[#111318] ${stageColor(
                          lead.stage
                        )}`}
                      >
                        {LEAD_STAGES.map((s) => (
                          <option key={s} value={s} className="text-[#111318]">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E7785] tabular-nums whitespace-nowrap">
                      {formatRelativeDate(lead.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(lead)}
                        aria-label={`Delete lead ${lead.name}`}
                        className="p-1.5 text-[#6E7785] hover:text-[#DC2626] rounded-lg hover:bg-white transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {/* Add Lead Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Add lead or contact"
        subtitle="Capture buyer, seller, or investor details for follow-up."
      >
        <form id="add-lead-form" onSubmit={handleSubmit} className="space-y-4">
          {error && <ErrorBanner message={error} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="lead-name">Full name *</FieldLabel>
              <Input
                id="lead-name"
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="lead-email">Email</FieldLabel>
              <Input
                id="lead-email"
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="lead-phone">Phone</FieldLabel>
              <Input
                id="lead-phone"
                type="text"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                className="font-mono"
              />
            </div>
            <div>
              <FieldLabel htmlFor="lead-type">Contact type</FieldLabel>
              <Select
                id="lead-type"
                value={draft.contactType}
                onChange={(e) => setDraft({ ...draft, contactType: e.target.value as ContactType })}
              >
                {CONTACT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="lead-source">Source</FieldLabel>
              <Select
                id="lead-source"
                value={draft.source}
                onChange={(e) => setDraft({ ...draft, source: e.target.value as LeadSource })}
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="lead-prop">Interested property</FieldLabel>
              <Select
                id="lead-prop"
                value={draft.propertyId}
                onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}
              >
                <option value="">General inquiry</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="lead-budget">Budget ({currency})</FieldLabel>
              <Input
                id="lead-budget"
                type="number"
                min="0"
                value={draft.budget}
                onChange={(e) => setDraft({ ...draft, budget: Number(e.target.value) })}
                className="font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="lead-notes">Notes</FieldLabel>
              <Textarea
                id="lead-notes"
                rows={2}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F0F2F5]">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save lead'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lead Follow-up & Transcript Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLeadId(null)}
        title={selectedLead?.name || ''}
        subtitle={
          selectedLead
            ? `${selectedLead.contactType} · ${selectedLead.source}${
                selectedLead.propertyName ? ` · ${selectedLead.propertyName}` : ''
              }`
            : undefined
        }
      >
        {selectedLead && (
          <form onSubmit={handleSaveLeadFollowUp} className="space-y-5">
            <dl className="grid grid-cols-2 gap-4 text-xs border-b border-[#F0F2F5] pb-4">
              <div>
                <dt className="text-[#6E7785]">Email</dt>
                <dd className="mt-0.5 font-medium text-[#111318] truncate">{selectedLead.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Phone</dt>
                <dd className="mt-0.5 font-mono text-[#111318]">{selectedLead.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Stage</dt>
                <dd className="mt-1">
                  <select
                    aria-label="Update lead stage"
                    value={selectedLead.stage}
                    onChange={(e) => onUpdateLead(selectedLead.id, { stage: e.target.value as LeadStage })}
                    className={`text-xs bg-white border border-[#D4D9E1] rounded-lg px-2.5 py-1.5 ${stageColor(
                      selectedLead.stage
                    )}`}
                  >
                    {LEAD_STAGES.map((s) => (
                      <option key={s} value={s} className="text-[#111318]">
                        {s}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Estimated Budget</dt>
                <dd className="mt-0.5 font-mono font-medium text-[#111318] tabular-nums">
                  {selectedLead.budget > 0 ? formatCurrency(selectedLead.budget, currency) : '—'}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="detail-date">Preferred Viewing Date</FieldLabel>
                <Input
                  id="detail-date"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="detail-assignee">Assigned Agent</FieldLabel>
                <Input
                  id="detail-assignee"
                  type="text"
                  value={editAssigned}
                  onChange={(e) => setEditAssigned(e.target.value)}
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="detail-notes">Follow-up Notes &amp; Inquiry Context</FieldLabel>
              <Textarea
                id="detail-notes"
                rows={4}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Call outcome, financing preference, viewing feedback..."
              />
            </div>

            {linkedConversation && linkedConversation.messages.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#F0F2F5]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111318]">Linked AI Conversation</span>
                  <span className="text-[#6E7785]">{linkedConversation.botName}</span>
                </div>
                <div className="bg-[#F8F9FB] border border-[#E4E7EB] rounded-xl p-3 space-y-2 max-h-48 overflow-y-auto">
                  {linkedConversation.messages.slice(-4).map((m) => (
                    <div key={m.id} className="text-xs leading-relaxed">
                      <span className="font-semibold text-[#111318]">
                        {m.role === 'visitor' ? 'Buyer' : 'AI Assistant'}:{' '}
                      </span>
                      <span className="text-[#4E5663]">{m.content}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#F0F2F5] flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDeleteTarget(selectedLead)}
                className="text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]"
              >
                Delete lead
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setSelectedLeadId(null)}>
                  Close
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={savingDetail}>
                  {savingDetail ? 'Saving...' : 'Save follow-up'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Safe Delete Lead Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete lead?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.name} and their inquiry notes from your pipeline? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete lead"
        busy={deleting}
      />
    </div>
  );
};
