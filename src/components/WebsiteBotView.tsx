import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  Property,
  VisitorConversation,
  WebsiteBotConfig,
  WebsiteBotFaq,
} from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';

interface WebsiteBotViewProps {
  bot: WebsiteBotConfig;
  properties: Property[];
  visitorConversations: VisitorConversation[];
  onSaveBot: (next: WebsiteBotConfig) => Promise<void>;
  onSyncWidgetLeads: () => Promise<number>;
}

const BRAND_PRESETS = ['#111318', '#0F172A', '#0F766E', '#1E3A8A', '#374151'];

export const WebsiteBotView: React.FC<WebsiteBotViewProps> = ({
  bot,
  properties,
  visitorConversations,
  onSaveBot,
  onSyncWidgetLeads,
}) => {
  const [draft, setDraft] = useState<WebsiteBotConfig>(bot);
  const [newDomain, setNewDomain] = useState('');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [tab, setTab] = useState<'config' | 'install' | 'history'>('config');
  const [copied, setCopied] = useState<'prod' | 'preview' | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const publicListingsCount = useMemo(
    () => properties.filter((p) => (draft.includeSoldListings ? true : p.status !== 'Sold')).length,
    [properties, draft.includeSoldListings]
  );

  const prodEmbedSnippet = `<script\n  src="https://widget.estsetup.com/embed.js"\n  data-widget-id="${draft.widgetId}"\n  async\n></script>`;
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const previewEmbedSnippet = `<script\n  src="${currentOrigin}/embed.js"\n  data-widget-id="${draft.widgetId}"\n  async\n></script>`;

  async function handleSave() {
    setSaving(true);
    try {
      await onSaveBot(draft);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy(text: string, which: 'prod' | 'preview') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard unavailable in some headless contexts
    }
  }

  function addDomain() {
    const clean = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean || draft.allowedDomains.includes(clean)) return;
    setDraft({ ...draft, allowedDomains: [...draft.allowedDomains, clean] });
    setNewDomain('');
  }

  function removeDomain(domain: string) {
    setDraft({ ...draft, allowedDomains: draft.allowedDomains.filter((d) => d !== domain) });
  }

  function addFaq() {
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    const item: WebsiteBotFaq = {
      id: `faq_${Date.now()}`,
      question: newFaqQ.trim(),
      answer: newFaqA.trim(),
    };
    setDraft({ ...draft, faqs: [...draft.faqs, item] });
    setNewFaqQ('');
    setNewFaqA('');
  }

  function removeFaq(id: string) {
    setDraft({ ...draft, faqs: draft.faqs.filter((f) => f.id !== id) });
  }

  async function handleSync() {
    setSyncing(true);
    try {
      await onSyncWidgetLeads();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      {/* KPI & Isolation Notice */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Public conversations', value: String(bot.totalConversations), sub: draft.enabled ? 'Widget active' : 'Widget paused' },
          { label: 'Visitor messages', value: String(bot.totalMessages), sub: 'Separate public AI agent' },
          { label: 'Leads captured', value: String(bot.totalLeadsCaptured), sub: 'Synced to Leads pipeline' },
          { label: 'Public listings exposed', value: String(publicListingsCount), sub: 'No PII or financials shared' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Tabs & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF1] rounded-lg" role="tablist" aria-label="Website AI Bot sections">
          {(
            [
              { id: 'config', label: 'Configuration & FAQs' },
              { id: 'install', label: 'Install & Preview' },
              { id: 'history', label: 'Visitor History' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-white text-[#111318] shadow-xs' : 'text-[#4E5663] hover:text-[#111318]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync leads</span>
          </button>
          <a
            href={`/widget/${encodeURIComponent(draft.widgetId)}`}
            target="_blank"
            rel="noreferrer"
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open widget</span>
          </a>
        </div>
      </div>

      {/* Main Split: Left Form / Right Live Sandboxed Preview */}
      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2 bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-[#F1F3F5] pb-4">
              <div>
                <h3 className="text-base font-semibold text-[#111318]">Assistant identity</h3>
                <p className="text-xs text-[#6E7785] mt-0.5">
                  Public Widget ID: <span className="font-mono text-[#111318]">{draft.widgetId}</span>
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  className="w-4 h-4 accent-[#111318]"
                />
                <span>{draft.enabled ? 'Enabled' : 'Paused'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bot-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Bot name
                </label>
                <input
                  id="bot-name"
                  type="text"
                  value={draft.botName}
                  onChange={(e) => setDraft({ ...draft, botName: e.target.value })}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1">Brand color</span>
                <div className="flex items-center gap-2">
                  {BRAND_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDraft({ ...draft, brandColor: c })}
                      aria-label={`Select color ${c}`}
                      className={`w-8 h-8 rounded-lg border cursor-pointer ${
                        draft.brandColor === c ? 'ring-2 ring-offset-2 ring-[#111318] border-transparent' : 'border-[#E4E7EB]'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="text"
                    aria-label="Custom hex brand color"
                    value={draft.brandColor}
                    onChange={(e) => setDraft({ ...draft, brandColor: e.target.value })}
                    className="w-24 h-8 px-2 text-xs font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bot-welcome" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Welcome message
                </label>
                <input
                  id="bot-welcome"
                  type="text"
                  value={draft.welcomeMessage}
                  onChange={(e) => setDraft({ ...draft, welcomeMessage: e.target.value })}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="bot-summary" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Business knowledge summary
                </label>
                <textarea
                  id="bot-summary"
                  rows={3}
                  value={draft.businessSummary}
                  onChange={(e) => setDraft({ ...draft, businessSummary: e.target.value })}
                  className="w-full p-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#F1F3F5] text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-[#4E5663]">
                <input
                  type="checkbox"
                  checked={draft.bookingEnabled}
                  onChange={(e) => setDraft({ ...draft, bookingEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[#111318]"
                />
                <span>Viewing requests</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[#4E5663]">
                <input
                  type="checkbox"
                  checked={draft.collectPhone}
                  onChange={(e) => setDraft({ ...draft, collectPhone: e.target.checked })}
                  className="w-4 h-4 accent-[#111318]"
                />
                <span>Collect phone</span>
              </label>
              <div className="flex items-center gap-2 text-[#6E7785]">
                <input
                  type="checkbox"
                  checked={false}
                  disabled
                  aria-label="Sold listings hidden from public widget"
                  className="w-4 h-4 accent-[#111318] opacity-50"
                />
                <span>Sold records hidden (server policy)</span>
              </div>
            </div>

            {/* Allowed Domains */}
            <div className="pt-4 border-t border-[#F1F3F5] space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-[#111318]">Allowed website domains</h4>
                <p className="text-xs text-[#6E7785]">
                  Requests from origins outside this list are rejected by the server.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Add allowed website domain"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="e.g. youragency.com"
                  className="flex-1 h-9 px-3 text-xs font-mono border border-[#D1D5DB] rounded-lg"
                />
                <button
                  type="button"
                  onClick={addDomain}
                  className="h-9 px-3.5 text-xs font-medium bg-[#111318] text-white rounded-lg cursor-pointer"
                >
                  Add domain
                </button>
              </div>
              <div className="divide-y divide-[#F1F3F5] border border-[#E4E7EB] rounded-lg">
                {draft.allowedDomains.map((d) => (
                  <div key={d} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-mono text-[#111318]">{d}</span>
                    <button
                      type="button"
                      onClick={() => removeDomain(d)}
                      aria-label={`Remove domain ${d}`}
                      className="text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* FAQs */}
            <div className="pt-4 border-t border-[#F1F3F5] space-y-3">
              <h4 className="text-sm font-semibold text-[#111318]">Frequently asked questions</h4>
              <div className="space-y-2">
                {draft.faqs.map((faq) => (
                  <div key={faq.id} className="p-3 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg flex items-start justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <div className="font-medium text-[#111318]">{faq.question}</div>
                      <div className="text-[#6E7785]">{faq.answer}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFaq(faq.id)}
                      aria-label={`Remove FAQ ${faq.question}`}
                      className="text-[#6E7785] hover:text-[#B91C1C] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2 pt-2">
                <input
                  type="text"
                  aria-label="New FAQ question"
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="Question (e.g. Do you offer virtual tours?)"
                  className="h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="New FAQ answer"
                    value={newFaqA}
                    onChange={(e) => setNewFaqA(e.target.value)}
                    placeholder="Answer..."
                    className="flex-1 h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={addFaq}
                    className="h-9 px-3 inline-flex items-center gap-1 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add FAQ</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-[#F1F3F5]">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save & sync bot'}
              </button>
            </div>
          </div>

          {/* Security Boundary Card */}
          <aside className="space-y-4">
            <div className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111318]">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                <span>Public agent isolation</span>
              </div>
              <p className="text-xs text-[#4E5663] leading-relaxed">
                This widget uses a strictly isolated AI context. It can ONLY read public listings and FAQs, and submit inquiries.
              </p>
              <dl className="divide-y divide-[#F1F3F5] text-xs pt-1">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Public listings &amp; prices</dt>
                  <dd className="text-[#0F766E] font-medium">Shared</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Internal chat history</dt>
                  <dd className="text-[#B91C1C] font-medium">Blocked</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Private client PII</dt>
                  <dd className="text-[#B91C1C] font-medium">Blocked</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Revenue &amp; paid balances</dt>
                  <dd className="text-[#B91C1C] font-medium">Blocked</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Admin mutation tools</dt>
                  <dd className="text-[#B91C1C] font-medium">Blocked</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
              <div className="text-xs font-semibold text-[#111318]">Widget status</div>
              <p className="text-xs text-[#6E7785] leading-relaxed">
                Last synced {formatRelativeDate(bot.updatedAt)} · Connected host allowlist: {draft.allowedDomains.length} domains.
              </p>
            </div>
          </aside>
        </div>
      )}

      {tab === 'install' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-4">
            <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#111318]">Production embed script</h3>
                  <p className="text-xs text-[#6E7785] mt-0.5">
                    Paste before <code className="font-mono">&lt;/body&gt;</code> on your real estate website once <code className="font-mono">widget.estsetup.com</code> DNS is connected.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(prodEmbedSnippet, 'prod')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer shrink-0"
                >
                  {copied === 'prod' ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'prod' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-4 bg-[#111318] text-[#F8F9FA] rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
                {prodEmbedSnippet}
              </pre>
            </div>

            <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#111318]">Current server preview script</h3>
                  <p className="text-xs text-[#6E7785] mt-0.5">Test immediately against this running host.</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(previewEmbedSnippet, 'preview')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer shrink-0"
                >
                  {copied === 'preview' ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'preview' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-3 bg-[#F8F9FA] border border-[#E4E7EB] text-[#111318] rounded-lg text-[11px] font-mono overflow-x-auto">
                {previewEmbedSnippet}
              </pre>
            </div>
          </div>

          <div className="bg-white border border-[#E4E7EB] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#111318]">Isolated iframe preview</span>
              <span className="text-[11px] text-[#6E7785] font-mono">/widget/{draft.widgetId}</span>
            </div>
            <iframe
              title="Live Website AI Widget Preview"
              src={`/widget/${encodeURIComponent(draft.widgetId)}?embed=1`}
              sandbox="allow-scripts allow-same-origin allow-forms"
              className="w-full h-[520px] rounded-xl border border-[#E4E7EB] bg-white"
            />
          </div>
        </div>
      )}

      {tab === 'history' && (
        <section className="bg-white border border-[#E4E7EB] rounded-xl divide-y divide-[#F1F3F5]">
          {visitorConversations.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#6E7785]">
              No visitor conversations logged yet.
            </div>
          ) : (
            visitorConversations.map((conv) => (
              <div key={conv.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <span className="text-sm font-semibold text-[#111318]">{conv.visitorName}</span>
                    <span className="ml-2 text-xs text-[#6E7785]">{conv.visitorEmail}</span>
                  </div>
                  <div className="text-xs text-[#6E7785] tabular-nums">
                    {conv.visitorDomain}
                    {conv.leadCaptured && <span className="ml-2 text-[#0F766E] font-medium">· Lead captured</span>}
                    <span className="ml-2">· {formatRelativeDate(conv.updatedAt)}</span>
                  </div>
                </div>
                <div className="space-y-2">
                  {conv.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`text-xs rounded-lg px-3 py-2 max-w-2xl ${
                        m.role === 'visitor'
                          ? 'bg-[#111318] text-white ml-auto'
                          : 'bg-[#F8F9FA] text-[#111318] border border-[#E4E7EB]'
                      }`}
                    >
                      {m.content}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
};
