import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BotPersonality,
  Property,
  VisitorConversation,
  WebsiteBotConfig,
  WebsiteBotFaq,
  WidgetPosition,
  WidgetTheme,
} from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  KpiCard,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  Textarea,
} from './ui';

interface WebsiteBotViewProps {
  bot: WebsiteBotConfig;
  bots: WebsiteBotConfig[];
  properties: Property[];
  visitorConversations: VisitorConversation[];
  onSelectBot: (botId: string) => void;
  onSaveBot: (next: WebsiteBotConfig) => Promise<void>;
  onSyncWidgetLeads: () => Promise<number>;
  onOpenInstallWizard: () => void;
}

const BRAND_PRESETS = ['#111318', '#0F172A', '#0F766E', '#1E3A8A', '#374151'];

const AI_MODELS = [
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Fast Balanced)' },
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
  { id: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B' },
];

export const WebsiteBotView: React.FC<WebsiteBotViewProps> = ({
  bot,
  bots,
  properties,
  visitorConversations,
  onSelectBot,
  onSaveBot,
  onSyncWidgetLeads,
  onOpenInstallWizard,
}) => {
  const [draft, setDraft] = useState<WebsiteBotConfig>(bot);
  const [newDomain, setNewDomain] = useState('');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [tab, setTab] = useState<'config' | 'install' | 'history'>('config');
  const [copied, setCopied] = useState<'prod' | 'preview' | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  useEffect(() => {
    setDraft(bot);
  }, [bot.id, bot.updatedAt]);

  const botConversations = useMemo(
    () => visitorConversations.filter((c) => c.widgetId === draft.widgetId),
    [visitorConversations, draft.widgetId]
  );

  const publicListingsCount = useMemo(
    () =>
      properties.filter((p) => (draft.includeSoldListings ? true : p.status !== 'Sold')).length,
    [properties, draft.includeSoldListings]
  );

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const prodEmbedSnippet = `<script\n  async\n  src="https://widget.estsetup.com/embed.js"\n  data-widget-id="${draft.widgetId}"\n  data-position="${draft.position ?? 'bottom-right'}"\n  data-theme="${draft.theme ?? 'light'}"\n  data-color="${draft.brandColor || '#111318'}"\n></script>`;
  const previewEmbedSnippet = `<script\n  async\n  src="${currentOrigin}/embed.js"\n  data-widget-id="${draft.widgetId}"\n  data-position="${draft.position ?? 'bottom-right'}"\n  data-theme="${draft.theme ?? 'light'}"\n  data-color="${draft.brandColor || '#111318'}"\n></script>`;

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
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    }
  }

  function addDomain() {
    const clean = newDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .split(':')[0];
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

  function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setAvatarError('Use PNG, JPEG, or WebP for bot avatars.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 160;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/webp', 0.85);
        setDraft((prev) => ({ ...prev, avatarUrl: dataUrl }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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
      <PageHeader
        eyebrow="Website & channels"
        title="Chatbot Builder"
        description="Customize your AI assistant personality, allowed domains, knowledge FAQs, and live embed preview."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSync}
              disabled={syncing}
              leadingIcon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              }
            >
              Sync leads
            </Button>
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Code2 className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={onOpenInstallWizard}
            >
              8-step Install Wizard
            </Button>
          </>
        }
      />

      {/* Top Bot Selector */}
      <Card padding="sm" className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="builder-bot-select" className="text-xs font-medium text-[#6E7785]">
            Editing chatbot:
          </label>
          <Select
            id="builder-bot-select"
            value={bot.id}
            onChange={(e) => onSelectBot(e.target.value)}
            className="w-auto min-w-[240px] h-9 text-xs font-semibold bg-[#F8F9FA]"
          >
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.botName} ({b.widgetId})
              </option>
            ))}
          </Select>
        </div>

        <a
          href={`/widget/${encodeURIComponent(draft.widgetId)}?theme=${draft.theme ?? 'light'}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D9E1] text-[#111318] rounded-lg hover:bg-[#F8F9FB] self-start md:self-auto"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Open standalone widget</span>
        </a>
      </Card>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Chatbot isolation summary">
        <KpiCard
          label="Public conversations"
          value={bot.totalConversations}
          detail={draft.enabled ? 'Widget active' : 'Widget paused'}
        />
        <KpiCard
          label="Visitor messages"
          value={bot.totalMessages}
          detail="Isolated public AI agent"
        />
        <KpiCard
          label="Leads captured"
          value={bot.totalLeadsCaptured}
          detail="Synced to Leads pipeline"
          tone="accent"
        />
        <KpiCard
          label="Public listings exposed"
          value={publicListingsCount}
          detail="No PII or financials shared"
        />
      </section>

      <div className="overflow-x-auto pb-1">
        <SegmentedTabs
          ariaLabel="Website AI Bot sections"
          value={tab}
          onChange={(val) => setTab(val)}
          options={[
            { id: 'config', label: 'Builder & AI Personality' },
            { id: 'install', label: 'Embed & Preview' },
            { id: 'history', label: 'Visitor History', count: botConversations.length },
          ]}
        />
      </div>

      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <Card padding="lg" className="lg:col-span-2 space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-[#F1F3F5] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#111318]">
                  Assistant identity &amp; branding
                </h2>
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
                <FieldLabel htmlFor="bot-name">Bot name</FieldLabel>
                <Input
                  id="bot-name"
                  type="text"
                  value={draft.botName}
                  onChange={(e) => setDraft({ ...draft, botName: e.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="bot-description">Description</FieldLabel>
                <Input
                  id="bot-description"
                  type="text"
                  value={draft.description ?? ''}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="24/7 website assistant for property buyers"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1.5">Brand color</span>
                <div className="flex items-center gap-2">
                  {BRAND_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDraft({ ...draft, brandColor: c })}
                      aria-label={`Select color ${c}`}
                      className={`w-8 h-8 rounded-lg border cursor-pointer ${
                        draft.brandColor === c
                          ? 'ring-2 ring-offset-2 ring-[#111318] border-transparent'
                          : 'border-[#E4E7EB]'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="text"
                    aria-label="Custom hex brand color"
                    value={draft.brandColor}
                    onChange={(e) => setDraft({ ...draft, brandColor: e.target.value })}
                    className="w-24 h-8 px-2 text-xs font-mono border border-[#D4D9E1] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1.5">Logo / Avatar</span>
                <div className="flex items-center gap-2">
                  {draft.avatarUrl && (
                    <img
                      src={draft.avatarUrl}
                      alt="Bot avatar"
                      className="w-8 h-8 rounded-lg object-cover border border-[#E4E7EB] shrink-0"
                    />
                  )}
                  <label className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium border border-[#D4D9E1] rounded-lg hover:bg-[#F8F9FA] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                  </label>
                  {draft.avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, avatarUrl: '' })}
                      className="text-xs text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {avatarError && <p className="text-[11px] text-[#B91C1C] mt-1">{avatarError}</p>}
              </div>

              <div className="sm:col-span-2">
                <FieldLabel htmlFor="bot-welcome">Welcome message</FieldLabel>
                <Input
                  id="bot-welcome"
                  type="text"
                  value={draft.welcomeMessage}
                  onChange={(e) => setDraft({ ...draft, welcomeMessage: e.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="bot-personality">AI personality</FieldLabel>
                <Select
                  id="bot-personality"
                  value={draft.personality ?? 'professional'}
                  onChange={(e) =>
                    setDraft({ ...draft, personality: e.target.value as BotPersonality })
                  }
                >
                  <option value="professional">Professional &amp; Direct</option>
                  <option value="friendly">Warm &amp; Friendly</option>
                  <option value="concise">Ultra Concise</option>
                  <option value="luxury">Luxury Concierge</option>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="bot-ai-model">Preferred Groq model</FieldLabel>
                <Select
                  id="bot-ai-model"
                  value={draft.aiModel ?? 'openai/gpt-oss-20b'}
                  onChange={(e) => setDraft({ ...draft, aiModel: e.target.value })}
                >
                  {AI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="bot-theme">Default theme &amp; position</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    id="bot-theme"
                    aria-label="Default widget theme"
                    value={draft.theme ?? 'light'}
                    onChange={(e) =>
                      setDraft({ ...draft, theme: e.target.value as WidgetTheme })
                    }
                    className="text-xs"
                  >
                    <option value="light">Light theme</option>
                    <option value="dark">Dark theme</option>
                  </Select>
                  <Select
                    aria-label="Default widget position"
                    value={draft.position ?? 'bottom-right'}
                    onChange={(e) =>
                      setDraft({ ...draft, position: e.target.value as WidgetPosition })
                    }
                    className="text-xs"
                  >
                    <option value="bottom-right">Bottom right</option>
                    <option value="bottom-left">Bottom left</option>
                  </Select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="bot-temp" className="text-xs font-medium text-[#4E5663]">
                    Response creativity (Temperature)
                  </label>
                  <span className="text-xs font-mono text-[#111318] tabular-nums">
                    {(draft.temperature ?? 0.2).toFixed(1)}
                  </span>
                </div>
                <input
                  id="bot-temp"
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={draft.temperature ?? 0.2}
                  onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
                  className="w-full accent-[#111318] h-9.5"
                />
              </div>

              <div className="sm:col-span-2">
                <FieldLabel htmlFor="bot-summary">Business knowledge summary</FieldLabel>
                <Textarea
                  id="bot-summary"
                  rows={3}
                  value={draft.businessSummary}
                  onChange={(e) => setDraft({ ...draft, businessSummary: e.target.value })}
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
                <h3 className="text-sm font-semibold text-[#111318]">Allowed website domains</h3>
                <p className="text-xs text-[#6E7785]">
                  Requests from origins outside this list are rejected by the server.
                </p>
              </div>
              <div className="flex gap-2">
                <Input
                  type="text"
                  aria-label="Add allowed website domain"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="e.g. youragency.com"
                  className="flex-1 text-xs font-mono"
                />
                <Button variant="primary" size="sm" onClick={addDomain}>
                  Add domain
                </Button>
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
              <h3 className="text-sm font-semibold text-[#111318]">Frequently asked questions</h3>
              <div className="space-y-2">
                {draft.faqs.map((faq) => (
                  <div
                    key={faq.id}
                    className="p-3 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg flex items-start justify-between gap-3"
                  >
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
                <Input
                  type="text"
                  aria-label="New FAQ question"
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="Question (e.g. Do you offer virtual tours?)"
                  className="text-xs"
                />
                <div className="flex gap-2">
                  <Input
                    type="text"
                    aria-label="New FAQ answer"
                    value={newFaqA}
                    onChange={(e) => setNewFaqA(e.target.value)}
                    placeholder="Answer..."
                    className="flex-1 text-xs"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={addFaq}
                    leadingIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    Add FAQ
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-[#F1F3F5]">
              <Button variant="primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save & sync chatbot'}
              </Button>
            </div>
          </Card>

          {/* Right Live Preview & Security Boundary Card */}
          <aside className="space-y-4">
            <Card padding="sm" className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-[#111318]">Live preview</span>
                <span className="text-[11px] text-[#6E7785] font-mono capitalize">
                  {draft.theme ?? 'light'} · {draft.personality ?? 'professional'}
                </span>
              </div>
              <iframe
                title="Live Website AI Widget Preview"
                src={`/widget/${encodeURIComponent(draft.widgetId)}?embed=1&theme=${draft.theme ?? 'light'}`}
                sandbox="allow-scripts allow-same-origin allow-forms"
                className="w-full h-[460px] rounded-xl border border-[#E4E7EB] bg-white"
              />
            </Card>

            <Card padding="md" className="space-y-3">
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
              </dl>
            </Card>
          </aside>
        </div>
      )}

      {tab === 'install' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-4">
            <Card padding="lg" className="space-y-4">
              <SectionHeader
                title="Production embed script"
                description="Paste before closing body tag on your real estate website."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleCopy(prodEmbedSnippet, 'prod')}
                    leadingIcon={
                      copied === 'prod' ? (
                        <Check className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    {copied === 'prod' ? 'Copied' : 'Copy'}
                  </Button>
                }
              />
              <pre className="p-4 bg-[#111318] text-[#F8F9FA] rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
                {prodEmbedSnippet}
              </pre>
            </Card>

            <Card padding="lg" className="space-y-3">
              <SectionHeader
                title="Current server preview script"
                description="Test immediately against this running host."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleCopy(previewEmbedSnippet, 'preview')}
                    leadingIcon={
                      copied === 'preview' ? (
                        <Check className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    {copied === 'preview' ? 'Copied' : 'Copy'}
                  </Button>
                }
              />
              <pre className="p-3 bg-[#F8F9FA] border border-[#E4E7EB] text-[#111318] rounded-lg text-[11px] font-mono overflow-x-auto">
                {previewEmbedSnippet}
              </pre>
            </Card>
          </div>

          <Card padding="sm" className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#111318]">Isolated iframe preview</span>
              <span className="text-[11px] text-[#6E7785] font-mono">/widget/{draft.widgetId}</span>
            </div>
            <iframe
              title="Live Website AI Widget Preview"
              src={`/widget/${encodeURIComponent(draft.widgetId)}?embed=1&theme=${draft.theme ?? 'light'}`}
              sandbox="allow-scripts allow-same-origin allow-forms"
              className="w-full h-[520px] rounded-xl border border-[#E4E7EB] bg-white"
            />
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <Card padding="none" className="divide-y divide-[#F1F3F5]">
          {botConversations.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title={`No visitor conversations yet for ${draft.botName}`}
                description="Once visitors start chatting on your embedded widget or property site, transcripts appear here."
              />
            </div>
          ) : (
            botConversations.map((conv) => (
              <div key={conv.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-sm font-semibold text-[#111318]">
                      {conv.visitorName}
                    </span>
                    <span className="ml-2 text-xs text-[#6E7785]">{conv.visitorEmail}</span>
                  </div>
                  <div className="text-xs text-[#6E7785] tabular-nums">
                    {conv.visitorDomain}
                    {conv.leadCaptured && (
                      <span className="ml-2 text-[#0F766E] font-medium">· Lead captured</span>
                    )}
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
        </Card>
      )}
    </div>
  );
};
