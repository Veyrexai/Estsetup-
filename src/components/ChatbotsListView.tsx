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
} from 'lucide-react';
import type { BotPersonality, WebsiteBotConfig } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  FieldLabel,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Select,
  StatusTag,
} from './ui';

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
      <PageHeader
        eyebrow="Website & channels"
        title="Website Chatbots"
        description="Create, configure, and ship embeddable AI sales assistants across your brokerage websites."
        actions={
          <Button
            variant="primary"
            leadingIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => {
              setFormError('');
              setCreateOpen(true);
            }}
          >
            Create chatbot
          </Button>
        }
      />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Chatbot fleet summary">
        <KpiCard
          label="Active chatbots"
          value={`${totals.activeCount} / ${bots.length}`}
          detail="Published widgets"
        />
        <KpiCard
          label="Visitor conversations"
          value={totals.conversations}
          detail="Across all domains"
        />
        <KpiCard
          label="Leads captured"
          value={totals.leads}
          detail="Synced to CRM pipeline"
          tone="accent"
        />
        <KpiCard
          label="Total messages"
          value={totals.messages}
          detail="Automated visitor replies"
        />
      </section>

      {/* Chatbot Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Configured chatbots">
        {bots.map((bot) => {
          const isSelected = bot.id === activeBotId;
          const verified = bot.domainVerificationStatus === 'verified';
          return (
            <Card
              key={bot.id}
              padding="md"
              className={`flex flex-col justify-between gap-5 transition-colors ${
                isSelected ? 'border-[#111318]' : ''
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
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-sm font-semibold text-[#111318] truncate">
                          {bot.botName}
                        </h2>
                        <StatusTag tone={bot.enabled ? 'success' : 'neutral'}>
                          {bot.enabled ? 'Live' : 'Paused'}
                        </StatusTag>
                      </div>
                      <p className="text-[11px] font-mono text-[#6E7785] truncate mt-0.5">
                        {bot.widgetId}
                      </p>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onToggleEnabled(bot.id)}
                    aria-label={`${bot.enabled ? 'Pause' : 'Enable'} ${bot.botName}`}
                    leadingIcon={
                      bot.enabled ? (
                        <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                      )
                    }
                  >
                    {bot.enabled ? 'Pause' : 'Enable'}
                  </Button>
                </div>

                {bot.description && (
                  <p className="text-xs text-[#4E5663] leading-relaxed line-clamp-2">
                    {bot.description}
                  </p>
                )}

                {/* Domain & Verification Meta */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3 py-2">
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
                        <span>
                          Verified{bot.verifiedDomain ? ` (${bot.verifiedDomain})` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#6E7785]">
                        {bot.domainVerificationStatus === 'failed'
                          ? 'Verification needed'
                          : 'Pending install'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Per-bot metrics */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenConversations(bot.id)}
                    className="text-left p-2.5 rounded-lg border border-[#E4E7EB] hover:border-[#111318] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1 text-[11px] text-[#6E7785]">
                      <MessageCircle className="w-3 h-3" aria-hidden="true" />
                      <span>Chats</span>
                    </div>
                    <div className="font-display text-base font-semibold text-[#111318] tabular-nums mt-0.5">
                      {bot.totalConversations}
                    </div>
                  </button>
                  <div className="p-2.5 rounded-lg border border-[#E4E7EB]">
                    <div className="flex items-center gap-1 text-[11px] text-[#6E7785]">
                      <Users className="w-3 h-3" aria-hidden="true" />
                      <span>Leads</span>
                    </div>
                    <div className="font-display text-base font-semibold text-[#111318] tabular-nums mt-0.5">
                      {bot.totalLeadsCaptured}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#E4E7EB]">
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
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Settings2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => {
                      onSelectBot(bot.id);
                      onEditBuilder(bot.id);
                    }}
                  >
                    Customize
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leadingIcon={<Code2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => {
                      onSelectBot(bot.id);
                      onOpenInstall(bot.id);
                    }}
                  >
                    Install
                  </Button>
                  <a
                    href={`/widget/${encodeURIComponent(bot.widgetId)}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Preview ${bot.botName} widget`}
                    className="min-h-[34px] w-[34px] inline-flex items-center justify-center border border-[#D4D9E1] text-[#4E5663] rounded-lg hover:text-[#111318] hover:bg-[#F8F9FB] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  {bots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(bot.id)}
                      aria-label={`Delete ${bot.botName}`}
                      className="min-h-[34px] w-[34px] inline-flex items-center justify-center border border-[#E4E7EB] text-[#6E7785] rounded-lg hover:text-[#B91C1C] hover:border-[#FECACA] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </section>

      {/* Safe Confirm Deletion */}
      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (!confirmDeleteId) return;
          const id = confirmDeleteId;
          setConfirmDeleteId(null);
          await onDeleteBot(id);
        }}
        title="Delete chatbot?"
        description="This removes the chatbot widget and revokes embed access for its Widget ID. Existing leads in your CRM remain preserved."
        confirmLabel="Delete chatbot"
      />

      {/* Create Chatbot Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create client chatbot"
        subtitle="Deploy a dedicated AI property concierge for your domain."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-chatbot-form"
              variant="primary"
              disabled={creating}
            >
              {creating ? 'Creating...' : 'Create chatbot'}
            </Button>
          </>
        }
      >
        <form id="create-chatbot-form" onSubmit={handleCreateSubmit} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}

          <div>
            <FieldLabel htmlFor="new-bot-name">Chatbot name</FieldLabel>
            <Input
              id="new-bot-name"
              type="text"
              required
              value={botName}
              onChange={(e) => setBotName(e.target.value)}
              placeholder="e.g. Harbor Residences Concierge"
            />
          </div>

          <div>
            <FieldLabel htmlFor="new-bot-desc">Short description</FieldLabel>
            <Input
              id="new-bot-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Answers buyer questions and books private tours"
            />
          </div>

          <div>
            <FieldLabel htmlFor="new-bot-welcome">Welcome message</FieldLabel>
            <Input
              id="new-bot-welcome"
              type="text"
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              placeholder="Hi! Ask me about available listings or schedule a viewing."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="new-bot-personality">AI personality</FieldLabel>
              <Select
                id="new-bot-personality"
                value={personality}
                onChange={(e) => setPersonality(e.target.value as BotPersonality)}
              >
                <option value="professional">Professional &amp; Direct</option>
                <option value="friendly">Warm &amp; Friendly</option>
                <option value="concise">Ultra Concise</option>
                <option value="luxury">Luxury Concierge</option>
              </Select>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#4E5663] mb-1.5">Brand color</span>
              <div className="flex items-center gap-2 h-9.5">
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
            <FieldLabel htmlFor="new-bot-domains">Allowed website domain(s)</FieldLabel>
            <Input
              id="new-bot-domains"
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="youragency.com, localhost"
              className="font-mono text-xs"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
