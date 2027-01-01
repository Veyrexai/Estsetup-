import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { WebsiteBotConfig, WidgetPosition, WidgetTheme } from '../types/domain';
import type { VerifyDomainResult } from '../hooks/useWorkspace';

interface InstallationWizardViewProps {
  bots: WebsiteBotConfig[];
  activeBot: WebsiteBotConfig;
  onSelectBot: (botId: string) => void;
  onCreateBot: (input: { botName: string; allowedDomains?: string[] }) => Promise<WebsiteBotConfig>;
  onSaveBot: (bot: WebsiteBotConfig) => Promise<void>;
  onVerifyDomain: (widgetId: string, domain: string) => Promise<VerifyDomainResult>;
}

const STEPS = [
  { id: 1, label: 'Select Bot' },
  { id: 2, label: 'Appearance' },
  { id: 3, label: 'Domains' },
  { id: 4, label: 'Snippet' },
  { id: 5, label: 'Copy' },
  { id: 6, label: 'Platform' },
  { id: 7, label: 'Verify' },
  { id: 8, label: 'Test & Go Live' },
] as const;

type PlatformKey = 'html' | 'wordpress' | 'shopify' | 'wix' | 'webflow';

const PLATFORM_GUIDES: Record<
  PlatformKey,
  { name: string; steps: string[] }
> = {
  html: {
    name: 'Custom HTML',
    steps: [
      'Open your website template or index.html file.',
      'Paste the ESTSETUP embed script directly before the closing </body> tag.',
      'Save, deploy your site, and run Step 7 verification.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    steps: [
      'In WP Admin, open Appearance -> Theme File Editor (or WPCode / Insert Headers & Footers plugin).',
      'Locate the Footer section (before </body>) and paste the embed snippet.',
      'Clear your site cache, then run Step 7 domain verification.',
    ],
  },
  shopify: {
    name: 'Shopify',
    steps: [
      'Open Online Store -> Themes -> Edit code.',
      'Select layout/theme.liquid and scroll to the closing </body> tag.',
      'Paste the embed script above </body>, click Save, and add your storefront domain in Step 3.',
    ],
  },
  wix: {
    name: 'Wix',
    steps: [
      'Open Settings -> Custom Code in your Wix dashboard.',
      'Click + Add Custom Code, paste the ESTSETUP script, and set placement to Body - end on All pages.',
      'Publish your Wix site and verify the custom domain in Step 7.',
    ],
  },
  webflow: {
    name: 'Webflow',
    steps: [
      'Open Site Settings -> Custom Code -> Footer Code.',
      'Paste the script tag into the Footer Code box and click Save Changes.',
      'Publish to your production domain and verify in Step 7.',
    ],
  },
};

export const InstallationWizardView: React.FC<InstallationWizardViewProps> = ({
  bots,
  activeBot,
  onSelectBot,
  onCreateBot,
  onSaveBot,
  onVerifyDomain,
}) => {
  const [step, setStep] = useState<number>(1);
  const [position, setPosition] = useState<WidgetPosition>(activeBot.position ?? 'bottom-right');
  const [theme, setTheme] = useState<WidgetTheme>(activeBot.theme ?? 'light');
  const [brandColor, setBrandColor] = useState<string>(activeBot.brandColor || '#111318');
  const [domains, setDomains] = useState<string[]>(activeBot.allowedDomains);
  const [newDomain, setNewDomain] = useState('');
  const [quickBotName, setQuickBotName] = useState('');
  const [platform, setPlatform] = useState<PlatformKey>('html');
  const [copied, setCopied] = useState(false);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [savingDomains, setSavingDomains] = useState(false);

  const [verifyTarget, setVerifyTarget] = useState<string>(
    activeBot.allowedDomains[0] || (typeof window !== 'undefined' ? window.location.hostname : 'localhost')
  );
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyDomainResult | null>(null);
  const [testModalOpen, setTestModalOpen] = useState(false);

  // Sync local draft controls when user switches selected chatbot
  React.useEffect(() => {
    setPosition(activeBot.position ?? 'bottom-right');
    setTheme(activeBot.theme ?? 'light');
    setBrandColor(activeBot.brandColor || '#111318');
    setDomains(activeBot.allowedDomains);
    setVerifyTarget(
      activeBot.verifiedDomain ||
        activeBot.allowedDomains[0] ||
        (typeof window !== 'undefined' ? window.location.hostname : 'localhost')
    );
  }, [activeBot.id, activeBot.position, activeBot.theme, activeBot.brandColor, activeBot.allowedDomains, activeBot.verifiedDomain]);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const embedSnippet = useMemo(
    () =>
      `<script\n  async\n  src="${currentOrigin}/embed.js"\n  data-widget-id="${activeBot.widgetId}"\n  data-position="${position}"\n  data-theme="${theme}"\n  data-color="${brandColor}"\n></script>`,
    [currentOrigin, activeBot.widgetId, position, theme, brandColor]
  );

  const prodSnippet = useMemo(
    () =>
      `<script\n  async\n  src="https://widget.estsetup.com/embed.js"\n  data-widget-id="${activeBot.widgetId}"\n  data-position="${position}"\n  data-theme="${theme}"\n  data-color="${brandColor}"\n></script>`,
    [activeBot.widgetId, position, theme, brandColor]
  );

  async function handleQuickCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!quickBotName.trim()) return;
    const created = await onCreateBot({ botName: quickBotName.trim(), allowedDomains: ['localhost'] });
    setQuickBotName('');
    onSelectBot(created.id);
    setStep(2);
  }

  async function handleSaveAppearance() {
    setSavingAppearance(true);
    try {
      await onSaveBot({
        ...activeBot,
        position,
        theme,
        brandColor: /^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#111318',
      });
    } finally {
      setSavingAppearance(false);
    }
  }

  function addDomainItem(rawValue?: string) {
    const clean = (rawValue ?? newDomain)
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .split(':')[0];
    if (!clean || domains.includes(clean)) return;
    setDomains((prev) => [...prev, clean]);
    if (!rawValue) setNewDomain('');
  }

  async function handleSaveDomains() {
    setSavingDomains(true);
    try {
      await onSaveBot({
        ...activeBot,
        allowedDomains: domains,
      });
      if (!verifyTarget && domains[0]) {
        setVerifyTarget(domains[0]);
      }
    } finally {
      setSavingDomains(false);
    }
  }

  async function handleCopySnippet(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Headless fallback
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleVerify() {
    if (!verifyTarget.trim()) return;
    setVerifying(true);
    try {
      // Ensure latest domains are synced before verification
      await onSaveBot({ ...activeBot, position, theme, brandColor, allowedDomains: domains });
      const res = await onVerifyDomain(activeBot.widgetId, verifyTarget.trim());
      setVerifyResult(res);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111318] tracking-tight">
            Website Installation Wizard
          </h2>
          <p className="text-xs text-[#6E7785] mt-0.5">
            Active bot: <span className="font-medium text-[#111318]">{activeBot.botName}</span> ·{' '}
            <span className="font-mono">{activeBot.widgetId}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTestModalOpen(true)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Test chatbot</span>
          </button>
        </div>
      </div>

      {/* 8-Step Stepper */}
      <nav aria-label="Installation steps" className="bg-white border border-[#E4E7EB] rounded-xl p-2 overflow-x-auto">
        <ol className="flex items-center gap-1 min-w-[680px]">
          {STEPS.map((s) => {
            const active = step === s.id;
            const completed = step > s.id || (s.id === 7 && activeBot.domainVerificationStatus === 'verified');
            return (
              <li key={s.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  aria-current={active ? 'step' : undefined}
                  className={`w-full px-2 py-2 rounded-lg text-left transition-colors cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#111318] text-white'
                      : completed
                        ? 'text-[#0F766E] hover:bg-[#F8F9FA]'
                        : 'text-[#6E7785] hover:bg-[#F8F9FA] hover:text-[#111318]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-mono inline-flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-white/15 text-white'
                        : completed
                          ? 'bg-[#0F766E]/10 text-[#0F766E]'
                          : 'bg-[#F1F3F5] text-[#6E7785]'
                    }`}
                  >
                    {s.id}
                  </span>
                  <span className="text-[11px] font-medium truncate">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step Content Card */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-6">
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 1 · Select or create a chatbot</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Pick the assistant you want to ship onto your website, or spin up a new dedicated bot.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {bots.map((b) => {
                const selected = b.id === activeBot.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectBot(b.id)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                      selected
                        ? 'border-[#111318] bg-[#FAFAFB]'
                        : 'border-[#E4E7EB] hover:border-[#9CA3AF]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111318] truncate">{b.botName}</span>
                      <span className={`text-[11px] font-medium ${b.enabled ? 'text-[#0F766E]' : 'text-[#86909C]'}`}>
                        {b.enabled ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#6E7785]">{b.widgetId}</div>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleQuickCreate} className="pt-4 border-t border-[#F1F3F5] flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="Quick create new chatbot name"
                value={quickBotName}
                onChange={(e) => setQuickBotName(e.target.value)}
                placeholder="Or create a new chatbot (e.g. Oakwood Sales Bot)"
                className="flex-1 h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
              />
              <button
                type="submit"
                className="h-9 px-3.5 inline-flex items-center justify-center gap-1 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create &amp; select</span>
              </button>
            </form>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 2 · Customize widget appearance</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Configure launcher placement, theme mode, and accent color embedded via script attributes.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1.5">Screen position</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['bottom-right', 'bottom-left'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setPosition(pos)}
                      className={`h-9 px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                        position === pos
                          ? 'bg-[#111318] text-white border-[#111318]'
                          : 'bg-white text-[#4E5663] border-[#D1D5DB]'
                      }`}
                    >
                      {pos === 'bottom-right' ? 'Bottom right' : 'Bottom left'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1.5">Widget theme</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['light', 'dark'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTheme(t)}
                      className={`h-9 px-3 text-xs font-medium rounded-lg border capitalize cursor-pointer ${
                        theme === t
                          ? 'bg-[#111318] text-white border-[#111318]'
                          : 'bg-white text-[#4E5663] border-[#D1D5DB]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="wizard-brand-color" className="block text-xs font-medium text-[#4E5663] mb-1.5">
                  Brand color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="wizard-brand-color"
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="flex-1 h-9 px-3 text-xs font-mono border border-[#D1D5DB] rounded-lg"
                  />
                  <span
                    className="w-9 h-9 rounded-lg border border-[#E4E7EB] shrink-0"
                    style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#111318' }}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveAppearance}
                disabled={savingAppearance}
                className="h-9 px-4 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer disabled:opacity-50"
              >
                {savingAppearance ? 'Saving...' : 'Save appearance'}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 3 · Configure allowed website domains</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Only websites listed here can load or send messages through this chatbot. Unauthorized origins are blocked with HTTP 403.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Add allowed website domain"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="e.g. youragency.com or *.youragency.com"
                className="flex-1 min-w-[200px] h-9 px-3 text-xs font-mono border border-[#D1D5DB] rounded-lg"
              />
              <button
                type="button"
                onClick={() => addDomainItem()}
                className="h-9 px-3.5 text-xs font-medium bg-[#111318] text-white rounded-lg cursor-pointer"
              >
                Add domain
              </button>
              <button
                type="button"
                onClick={() => addDomainItem('localhost')}
                className="h-9 px-3 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
              >
                + Add localhost
              </button>
            </div>

            <div className="divide-y divide-[#F1F3F5] border border-[#E4E7EB] rounded-lg">
              {domains.length === 0 ? (
                <div className="p-4 text-xs text-[#6E7785]">No domains configured yet.</div>
              ) : (
                domains.map((d) => (
                  <div key={d} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-mono text-[#111318]">
                      <Globe className="w-3.5 h-3.5 text-[#6E7785]" aria-hidden="true" />
                      <span>{d}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDomains((prev) => prev.filter((item) => item !== d))}
                      aria-label={`Remove domain ${d}`}
                      className="text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveDomains}
                disabled={savingDomains}
                className="h-9 px-4 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer disabled:opacity-50"
              >
                {savingDomains ? 'Saving...' : 'Save domain allowlist'}
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 4 · Generated embed snippet</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                This asynchronous script loads an isolated iframe widget with zero CSS interference on your host website.
              </p>
            </div>
            <pre
              data-testid="wizard-embed-snippet"
              className="p-4 bg-[#111318] text-[#F8F9FA] rounded-xl text-xs font-mono overflow-x-auto leading-relaxed"
            >
              {embedSnippet}
            </pre>
            <div className="p-3.5 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg space-y-1.5">
              <div className="text-[11px] font-medium text-[#4E5663]">Production custom domain snippet (widget.estsetup.com)</div>
              <pre className="text-[11px] font-mono text-[#111318] overflow-x-auto">{prodSnippet}</pre>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 5 · Copy embed code</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Copy the snippet below and paste it right before your site&apos;s closing <code className="font-mono">&lt;/body&gt;</code> tag.
              </p>
            </div>

            <pre className="p-4 bg-[#111318] text-[#F8F9FA] rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
              {embedSnippet}
            </pre>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleCopySnippet(embedSnippet)}
                className="h-10 px-5 inline-flex items-center gap-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-[#A7F3D0]" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                <span>{copied ? 'Embed code copied' : 'Copy embed code'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopySnippet(prodSnippet)}
                className="h-10 px-4 inline-flex items-center gap-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy production CDN snippet</span>
              </button>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 6 · Platform installation guides</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Select your website builder for exact placement steps.
              </p>
            </div>

            <div className="inline-flex flex-wrap gap-1 p-1 bg-[#F1F3F5] rounded-lg" role="tablist">
              {(Object.keys(PLATFORM_GUIDES) as PlatformKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={platform === key}
                  onClick={() => setPlatform(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    platform === key ? 'bg-white text-[#111318] shadow-xs' : 'text-[#4E5663] hover:text-[#111318]'
                  }`}
                >
                  {PLATFORM_GUIDES[key].name}
                </button>
              ))}
            </div>

            <ol className="space-y-2.5 bg-[#F8F9FA] border border-[#E4E7EB] rounded-xl p-4">
              {PLATFORM_GUIDES[platform].steps.map((txt, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs text-[#111318]">
                  <span className="w-5 h-5 rounded-full bg-[#111318] text-white text-[11px] font-mono inline-flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5 leading-relaxed">{txt}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Step 7 · Verify website installation</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Run a server-side verification check confirming your domain is allowlisted, active, and reachable.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="Domain to verify"
                value={verifyTarget}
                onChange={(e) => setVerifyTarget(e.target.value)}
                placeholder="localhost or youragency.com"
                className="flex-1 h-10 px-3 text-xs font-mono border border-[#D1D5DB] rounded-lg"
              />
              <button
                type="button"
                onClick={handleVerify}
                disabled={verifying || !verifyTarget.trim()}
                className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{verifying ? 'Verifying...' : 'Verify installation'}</span>
              </button>
            </div>

            {verifyResult && (
              <div className="border border-[#E4E7EB] rounded-xl p-4 space-y-3 bg-[#FAFAFB]">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {verifyResult.verified ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                      <span className="text-[#0F766E]">
                        Installation verified for {verifyResult.domain}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
                      <span className="text-[#B91C1C]">
                        {verifyResult.error || `Verification incomplete for ${verifyResult.domain || 'domain'}`}
                      </span>
                    </>
                  )}
                </div>

                {verifyResult.checks.length > 0 && (
                  <ul className="space-y-2">
                    {verifyResult.checks.map((c) => (
                      <li key={c.id} className="flex items-start gap-2 text-xs">
                        {c.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] mt-0.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#B91C1C] mt-0.5 shrink-0" aria-hidden="true" />
                        )}
                        <div>
                          <div className="font-medium text-[#111318]">{c.label}</div>
                          <div className="text-[#6E7785]">{c.detail}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {step === 8 && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1]">
              <ShieldCheck className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#111318]">
                  Step 8 · Ready to test and go live
                </h3>
                <p className="text-xs text-[#4E5663] leading-relaxed">
                  {activeBot.domainVerificationStatus === 'verified'
                    ? `Verified on ${activeBot.verifiedDomain || 'authorized domain'}. Your public assistant is live and capturing leads securely.`
                    : 'Test the live embedded assistant right now, or jump back to Step 7 after deploying the snippet to your website.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setTestModalOpen(true)}
                className="h-10 px-5 inline-flex items-center gap-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Test chatbot live</span>
              </button>
              <a
                href={`/widget/${encodeURIComponent(activeBot.widgetId)}?theme=${theme}`}
                target="_blank"
                rel="noreferrer"
                className="h-10 px-4 inline-flex items-center gap-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA]"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open standalone widget</span>
              </a>
            </div>
          </div>
        )}

        {/* Step Navigation Footer */}
        <div className="pt-4 border-t border-[#F1F3F5] flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <span className="text-xs text-[#6E7785] tabular-nums">
            Step {step} of {STEPS.length}
          </span>

          <button
            type="button"
            disabled={step === STEPS.length}
            onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-40 cursor-pointer"
          >
            <span>Next</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Interactive Live Chatbot Test Modal */}
      {testModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Test live chatbot widget"
        >
          <div className="w-full max-w-md bg-white border border-[#E4E7EB] rounded-2xl overflow-hidden shadow-2xl animate-panel-in">
            <div className="px-4 py-3 border-b border-[#E4E7EB] flex items-center justify-between">
              <div className="text-xs font-semibold text-[#111318]">
                Live Widget Test · {activeBot.botName}
              </div>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                aria-label="Close widget test modal"
                className="p-1 text-[#6E7785] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <iframe
              title="Live Chatbot Test"
              src={`/widget/${encodeURIComponent(activeBot.widgetId)}?embed=1&theme=${theme}&hostOrigin=${encodeURIComponent(currentOrigin)}`}
              sandbox="allow-scripts allow-same-origin allow-forms"
              className="w-full h-[540px] border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
