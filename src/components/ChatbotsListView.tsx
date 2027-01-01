import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Code2,
  ExternalLink,
  Globe,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { BotPersonality, WebsiteBotConfig } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';

interface ChatbotsListViewProps {
  bots: WebsiteBotConfig[];
  activeBotId: string;
  openCreateSignal: number;
  onSelectBot: (botId: string) => void;
  onCreateBot: (input: {
    botName: string;
    description?: string;
    welcomeMessage?: string;
    brandColor?: string;
    allowedDomains?: string[];
    personality?: BotPersonality;
  }) => Promise<WebsiteBotConfig>;
  onToggleEnabled: (botId: string) => Promise<void>;
  onDeleteBot: (botId: string) => Promise<void>;
  onEditBuilder: (botId: string) => void;
  onOpenInstall: (botId: string) => void;
  onOpenConversations: (botId: string) => void;
}

const BRAND_PRESETS = ['#111318', '#0F766E', '#1D4ED8', '#374151', '#7C3AED'];

export const ChatbotsListView: React.FC<ChatbotsListViewProps> = ({
  bots,
  activeBotId,
  openCreateSignal,
  onSelectBot,
  onCreateBot,
  onToggleEnabled,
  onDeleteBot,
  onEditBuilder,
  onOpenInstall,
  onOpenConversations,
}) => {
  const [createOpen, setCreateOpen] = useState(false);
  const [botName, setBotName] = useState('');
  const [description, setDescription] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [brandColor, setBrandColor] = useState('#111318');
  const [domainInput, setDomainInput] = useState('');
  const [personality, setPersonality] = useState<BotPersonality>('professional');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const lastSignalRef = useRef(openCreateSignal);
  useEffect(() => {
    if (openCreateSignal !== lastSignalRef.current) {
      lastSignalRef.current = openCreateSignal;
      setFormError('');
      setCreateOpen(true);
    }
  });

  const totals = useMemo(() => {
    const activeCount = bots.filter((b) => b.enabled).length;
    const conversations = bots.reduce((sum, b) => sum + b.totalConversations, 0);
    const leads = bots.reduce((sum, b) => sum + b.totalLeadsCaptured, 0);
    const messages = bots.reduce((sum, b) => sum + b.totalMessages, 0);
    return { activeCount, conversations, leads, messages };
  }, [bots]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = botName.trim();
    if (!trimmed) {
      setFormError('Chatbot name is required.');
      return;
    }
    setCreating(true);
    setFormError('');
    try {
      const domains = domainInput
        .split(/[,\s]+/)
        .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0])
        .filter(Boolean);
      await onCreateBot({
        botName: trimmed,
        description: description.trim(),
        welcomeMessage: welcomeMessage.trim() || undefined,
        brandColor,
        allowedDomains: domains.length > 0 ? domains : ['localhost'],
        personality,
      });
      setCreateOpen(false);
      setBotName('');
      setDescription('');
      setWelcomeMessage('');
      setDomainInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create chatbot.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      {/* Header & Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111318] tracking-tight">
            Client Chatbots
          </h2>
          <p className="text-xs text-[#6E7785] mt-0.5">
            Create, configure, and ship embeddable AI assistants across your agency websites.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setCreateOpen(true);
          }}
          className="h-9 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Create chatbot</span>
        </button>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Chatbot fleet summary">
        {[
          { label: 'Active chatbots', value: `${totals.activeCount} / ${bots.length}`, sub: 'Published widgets' },
          { label: 'Visitor conversations', value: String(totals.conversations), sub: 'Across all domains' },
          { label: 'Leads captured', value: String(totals.leads), sub: 'Synced to CRM pipeline' },
          { label: 'Total messages', value: String(totals.messages), sub: 'Automated visitor replies' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Chatbot Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Configured chatbots">
        {bots.map((bot) => {
          const isSelected = bot.id === activeBotId;
          const verified = bot.domainVerificationStatus === 'verified';
          return (
            <article
              key={bot.id}
              className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-5 transition-colors ${
                isSelected ? 'border-[#111318]' : 'border-[#E4E7EB]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {bot.avatarUrl ? (
                      <img
                        src={bot.avatarUrl}
                        alt=""
                        className="w-10 h-10 rounded-lg object-cover border border-[#E4E7EB] shrink-0"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: bot.brandColor || '#111318' }}
                      >
                        <Bot className="w-5 h-5" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-semibold text-[#111318] truncate">
                          {bot.botName}
                        </h3>
                        <span
                          className={`text-[11px] font-medium ${
                            bot.enabled ? 'text-[#0F766E]' : 'text-[#86909C]'
                          }`}
                        >
                          · {bot.enabled ? 'Live' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#6E7785] truncate mt-0.5">{bot.widgetId}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleEnabled(bot.id)}
                    aria-label={`${bot.enabled ? 'Pause' : 'Enable'} ${bot.botName}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer shrink-0 transition-colors ${
                      bot.enabled
                        ? 'border-[#D1D5DB] text-[#111318] hover:bg-[#F8F9FA]'
                        : 'border-[#0F766E] text-[#0F766E] hover:bg-[#F0FDFA]'
                    }`}
                  >
                    {bot.enabled ? (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Enable</span>
                      </>
                    )}
                  </button>
                </div>

                {bot.description && (
                  <p className="text-xs text-[#4E5663] leading-relaxed line-clamp-2">{bot.description}</p>
                )}

                {/* Domain & Verification Meta */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F8F9FA] border border-[#F1F3F5] rounded-lg px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[#4E5663] min-w-0">
                    <Globe className="w-3.5 h-3.5 text-[#6E7785] shrink-0" aria-hidden="true" />
                    <span className="font-mono text-[11px] truncate">
                      {bot.allowedDomains.length > 0 ? bot.allowedDomains.join(', ') : 'No domains'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] shrink-0">
                    {verified ? (
                      <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verified{bot.verifiedDomain ? ` (${bot.verifiedDomain})` : ''}</span>
                      </span>
                    ) : (
                      <span className="text-[#6E7785]">
                        {bot.domainVerificationStatus === 'failed' ? 'Verification needed' : 'Pending install'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Per-bot metrics */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenConversations(bot.id)}
                    className="text-left p-2.5 rounded-lg border border-[#F1F3F5] hover:border-[#D1D5DB] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1 text-[11px] text-[#6E7785]">
                      <MessageCircle className="w-3 h-3" aria-hidden="true" />
                      <span>Chats</span>
                    </div>
                    <div className="font-display text-base font-semibold text-[#111318] tabular-nums mt-0.5">
                      {bot.totalConversations}
                    </div>
                  </button>
                  <div className="p-2.5 rounded-lg border border-[#F1F3F5]">
                    <div className="flex items-center gap-1 text-[11px] text-[#6E7785]">
                      <Users className="w-3 h-3" aria-hidden="true" />
                      <span>Leads</span>
                    </div>
                    <div className="font-display text-base font-semibold text-[#111318] tabular-nums mt-0.5">
                      {bot.totalLeadsCaptured}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#F1F3F5]">
                    <div className="text-[11px] text-[#6E7785]">Personality</div>
                    <div className="text-xs font-medium text-[#111318] capitalize mt-1 truncate">
                      {bot.personality || 'professional'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Row */}
              <div className="pt-3 border-t border-[#F1F3F5] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#86909C] tabular-nums">
                  Updated {formatRelativeDate(bot.updatedAt)}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBot(bot.id);
                      onEditBuilder(bot.id);
                    }}
                    className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-md hover:bg-[#F8F9FA] cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Customize</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBot(bot.id);
                      onOpenInstall(bot.id);
                    }}
                    className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#262B35] cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Install</span>
                  </button>
                  <a
                    href={`/widget/${encodeURIComponent(bot.widgetId)}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Preview ${bot.botName} widget`}
                    className="h-8 w-8 inline-flex items-center justify-center border border-[#E4E7EB] text-[#4E5663] rounded-md hover:text-[#111318] hover:bg-[#F8F9FA]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  {bots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(bot.id)}
                      aria-label={`Delete ${bot.botName}`}
                      className="h-8 w-8 inline-flex items-center justify-center border border-[#E4E7EB] text-[#6E7785] rounded-md hover:text-[#B91C1C] hover:border-[#FECACA] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm chatbot deletion"
        >
          <div className="w-full max-w-sm bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-base font-semibold text-[#111318]">Delete chatbot?</h3>
            <p className="text-xs text-[#4E5663] leading-relaxed">
              This removes the chatbot widget and revokes embed access for its Widget ID. Existing leads in your CRM remain preserved.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await onDeleteBot(id);
                }}
                className="px-3.5 py-2 text-xs font-medium bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] cursor-pointer"
              >
                Delete chatbot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Chatbot Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create new chatbot"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4 shadow-2xl animate-panel-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#111318]">Create client chatbot</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="p-1 text-[#6E7785] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <div className="p-3 text-xs bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-lg">
                {formError}
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label htmlFor="new-bot-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Chatbot name
                </label>
                <input
                  id="new-bot-name"
                  type="text"
                  required
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="e.g. Harbor Residences Concierge"
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>

              <div>
                <label htmlFor="new-bot-desc" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Short description
                </label>
                <input
                  id="new-bot-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Answers buyer questions and books private tours"
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>

              <div>
                <label htmlFor="new-bot-welcome" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Welcome message
                </label>
                <input
                  id="new-bot-welcome"
                  type="text"
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  placeholder="Hi! Ask me about available listings or schedule a viewing."
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="new-bot-personality" className="block text-xs font-medium text-[#4E5663] mb-1">
                    AI personality
                  </label>
                  <select
                    id="new-bot-personality"
                    value={personality}
                    onChange={(e) => setPersonality(e.target.value as BotPersonality)}
                    className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="professional">Professional &amp; Direct</option>
                    <option value="friendly">Warm &amp; Friendly</option>
                    <option value="concise">Ultra Concise</option>
                    <option value="luxury">Luxury Concierge</option>
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#4E5663] mb-1">Brand color</span>
                  <div className="flex items-center gap-2 h-10">
                    {BRAND_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBrandColor(c)}
                        aria-label={`Select color ${c}`}
                        className={`w-7 h-7 rounded-md cursor-pointer ${
                          brandColor === c ? 'ring-2 ring-offset-2 ring-[#111318]' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="new-bot-domains" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Allowed website domain(s)
                </label>
                <input
                  id="new-bot-domains"
                  type="text"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="youragency.com, localhost"
                  className="w-full h-10 px-3 text-xs font-mono border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#F1F3F5]">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Creating...' : 'Create chatbot'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
