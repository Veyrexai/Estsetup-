import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type {
  ContactType,
  CurrencyCode,
  Lead,
  LeadDraft,
  LeadSource,
  LeadStage,
  Organization,
  Property,
  WebsiteBotConfig,
} from '../types/domain';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';
import { downloadLeadsCsv, downloadLeadsPdf } from '../lib/reportExport';

interface LeadsViewProps {
  organization: Organization;
  leads: Lead[];
  properties: Property[];
  bots: WebsiteBotConfig[];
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

  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<LeadDraft>(EMPTY_LEAD);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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

  async function handleSync() {
    setSyncing(true);
    try {
      await onSyncWidgetLeads();
    } finally {
      setSyncing(false);
    }
  }

  function handleExport(fmt: 'csv' | 'pdf') {
    const scope = [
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
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Lead pipeline metrics">
        {[
          { label: 'Active leads', value: String(counts.active), sub: `${leads.length} total contacts` },
          { label: 'From Website Bot', value: String(counts.fromBot), sub: 'Captured automatically' },
          { label: 'Viewings scheduled', value: String(counts.scheduled), sub: 'Upcoming tours' },
          {
            label: 'Estimated budget pool',
            value: formatCurrency(counts.pipelineValue, currency),
            sub: 'Excluding lost leads',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Toolbar */}
      <section className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="leads-search" className="sr-only">
            Search leads
          </label>
          <input
            id="leads-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search buyers, emails, chatbot, or listings..."
            className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter leads by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as LeadStage | 'All')}
            className="h-10 px-3 text-xs font-medium bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
          >
            <option value="All">All stages</option>
            {LEAD_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter leads by contact type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as ContactType | 'All')}
            className="h-10 px-3 text-xs font-medium bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
          >
            <option value="All">All types</option>
            {CONTACT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {bots.length > 0 && (
            <select
              aria-label="Filter leads by chatbot"
              value={botFilter}
              onChange={(e) => setBotFilter(e.target.value)}
              className="h-10 px-3 text-xs font-medium bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
            >
              <option value="All">All chatbots</option>
              {bots.map((b) => (
                <option key={b.widgetId} value={b.widgetId}>
                  {b.botName}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync bot leads</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            aria-label="Export Leads CSV"
            className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            aria-label="Export Leads PDF"
            className="h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>PDF</span>
          </button>
        </div>
      </section>

      {/* Table */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <h3 className="text-base font-semibold text-[#111318]">No matching leads</h3>
            <p className="text-sm text-[#6E7785]">
              Add a buyer or seller inquiry, use AI Manager ("Add lead Maya Patel for Harbor Loft"), or collect leads via your embedded chatbots.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785]">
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
            <tbody className="divide-y divide-[#F1F3F5] text-sm">
              {filtered.map((lead) => (
                <tr key={lead.id} className="hover:bg-[#F8F9FA] transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#111318]">{lead.name}</div>
                    <div className="text-xs text-[#6E7785]">
                      {lead.email || 'No email'}
                      {lead.phone ? ` · ${lead.phone}` : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                    <span className="font-medium text-[#111318]">{lead.contactType}</span>
                    <span className="mx-1.5 text-[#D1D5DB]">·</span>
                    <span>{lead.source}</span>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                    {lead.botName ? (
                      <span className="font-medium text-[#111318]">{lead.botName}</span>
                    ) : lead.source === 'Website Bot' ? (
                      <span>Website Assistant</span>
                    ) : (
                      <span className="text-[#86909C]">—</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                    <div>{lead.propertyName || 'General inquiry'}</div>
                    {lead.preferredDate && (
                      <div className="text-[11px] text-[#6E7785] tabular-nums">Viewing: {lead.preferredDate}</div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#111318] tabular-nums">
                    {lead.budget > 0 ? formatCurrency(lead.budget, currency) : '—'}
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      aria-label={`Stage for ${lead.name}`}
                      value={lead.stage}
                      onChange={(e) => onUpdateLead(lead.id, { stage: e.target.value as LeadStage })}
                      className={`text-xs bg-transparent border border-[#E4E7EB] rounded-md px-2 py-1 focus:outline-none focus:border-[#111318] cursor-pointer ${stageColor(lead.stage)}`}
                    >
                      {LEAD_STAGES.map((s) => (
                        <option key={s} value={s} className="text-[#111318]">
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums whitespace-nowrap">
                    {formatRelativeDate(lead.updatedAt)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteLead(lead.id)}
                      aria-label={`Delete lead ${lead.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Add Lead Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add new lead"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4 shadow-2xl animate-panel-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#111318]">Add lead or contact</h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close lead form"
                className="p-1.5 text-[#6E7785] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg p-3">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="lead-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Full name
                </label>
                <input
                  id="lead-name"
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>
              <div>
                <label htmlFor="lead-email" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Email
                </label>
                <input
                  id="lead-email"
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>
              <div>
                <label htmlFor="lead-phone" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Phone
                </label>
                <input
                  id="lead-phone"
                  type="text"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>
              <div>
                <label htmlFor="lead-type" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Contact type
                </label>
                <select
                  id="lead-type"
                  value={draft.contactType}
                  onChange={(e) => setDraft({ ...draft, contactType: e.target.value as ContactType })}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                >
                  {CONTACT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lead-source" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Source
                </label>
                <select
                  id="lead-source"
                  value={draft.source}
                  onChange={(e) => setDraft({ ...draft, source: e.target.value as LeadSource })}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                >
                  {LEAD_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lead-prop" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Interested property
                </label>
                <select
                  id="lead-prop"
                  value={draft.propertyId}
                  onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                >
                  <option value="">General inquiry</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lead-budget" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Budget ({currency})
                </label>
                <input
                  id="lead-budget"
                  type="number"
                  min="0"
                  value={draft.budget}
                  onChange={(e) => setDraft({ ...draft, budget: Number(e.target.value) })}
                  className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="lead-notes" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Notes
                </label>
                <textarea
                  id="lead-notes"
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className="w-full p-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F3F5]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save lead'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
