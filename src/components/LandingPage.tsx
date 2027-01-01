import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Globe,
  KeyRound,
  Layers,
  Lock,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { DEFAULT_PRICING_CONFIG } from '../lib/pricing';
import { formatCurrency } from '../lib/businessLogic';
import { SEED_IMAGES } from '../data/seedData';
import { PropertyImage } from './PropertyImage';

interface LandingPageProps {
  onLaunchWorkspace: () => void;
  onSignIn: () => void;
  onOpenWidgetDemo: () => void;
}

type DemoTab = 'chat' | 'portfolio' | 'status' | 'analytics';

const DEMO_TABS: Array<{ id: DemoTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'portfolio', label: 'Property Portfolio', icon: Building2 },
  { id: 'status', label: 'Status Updates', icon: Layers },
  { id: 'analytics', label: 'Business Analytics', icon: BarChart3 },
];

const FEATURES = [
  {
    icon: MessageSquare,
    title: 'AI Business Manager',
    body: 'Update prices, mark sales closed, record deposits, and search listings in plain language with confirmation safety gates.',
  },
  {
    icon: Building2,
    title: 'Portfolio Management',
    body: 'Store up to 10 compressed photos per property, pick cover imagery, browse full-screen galleries, and track payment status.',
  },
  {
    icon: Bot,
    title: 'Website AI Assistant',
    body: 'Embed a sandboxed public assistant on your brokerage site that answers listing questions and books viewing inquiries.',
  },
  {
    icon: UserPlus,
    title: 'Automated Lead Collection',
    body: 'Capture buyer, seller, and investor inquiries from both your website widget and internal AI chat in one organized pipeline.',
  },
  {
    icon: Receipt,
    title: 'Transaction Management',
    body: 'Record sales, reservation deposits, and installment payments with unique idempotency keys and clean references.',
  },
  {
    icon: BarChart3,
    title: 'Business Analytics',
    body: 'Monitor total portfolio value, monthly revenue velocity, available inventory, and lead conversion directly from live records.',
  },
  {
    icon: Users,
    title: 'Multi-user Workspace',
    body: 'Invite managers and agents inside your organization with role-based permissions for Owner, Admin, and Agent accounts.',
  },
  {
    icon: Sparkles,
    title: 'AI-powered Insights',
    body: 'Receive concise summaries of open balances, this month’s closings, active listings, and follow-up priorities.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Connect your portfolio',
    body: 'Import your properties, upload listing photography, and invite your brokerage team into your isolated workspace.',
  },
  {
    step: '02',
    title: 'Tell AI what happened',
    body: 'Type natural updates like “Mark Oak Street as sold for $450,000” or “Create a new buyer lead for John.”',
  },
  {
    step: '03',
    title: 'Watch records update',
    body: 'Confirm consequential changes once. Portfolio status, revenue analytics, transactions, and audit logs stay in sync.',
  },
];

const SECURITY_ITEMS = [
  {
    icon: Layers,
    title: 'Private Workspaces',
    body: 'Every brokerage operates inside its own tenant namespace so property records, leads, and financials never mix.',
  },
  {
    icon: ShieldCheck,
    title: 'Organization Isolation',
    body: 'Server-validated membership checks and database security rules restrict reads and writes to authorized workspace members.',
  },
  {
    icon: Lock,
    title: 'Secure Authentication',
    body: 'Verified sign-in tokens protect workspace endpoints while the public website widget stays isolated with public-only listings.',
  },
  {
    icon: KeyRound,
    title: 'Protected AI Infrastructure',
    body: 'Provider keys (Groq primary and OpenRouter fallback) execute strictly server-side—never exposed to browser code.',
  },
];

const FAQS = [
  {
    q: 'How does the AI Business Manager update my records?',
    a: 'When you send a natural-language instruction, our server-side AI (Groq primary with OpenRouter fallback) converts it into a validated structured tool call. Financial and destructive updates always pause for your explicit confirmation before saving and writing an audit log entry.',
  },
  {
    q: 'How many photos can I upload for each property?',
    a: 'You can upload up to 10 JPG, PNG, or WebP images per property from desktop or mobile camera/gallery. Photos are automatically compressed for fast loading, one cover image appears on Portfolio cards, and clicking a listing opens the full gallery carousel and lightbox viewer.',
  },
  {
    q: 'How do I install the Website AI Assistant on my site?',
    a: 'Copy the single embed script tag from the Website AI Bot page inside your workspace and paste it before your site’s closing body tag. Add your approved domain to the allowlist so the widget only runs on authorized websites.',
  },
  {
    q: 'Can visitors using the Website AI Bot see my private financial data?',
    a: 'No. The public widget runs in a separate sandboxed context and only receives publicly visible listing fields and FAQs. It never sees internal chat history, paid balances, private buyer contacts, or mutation tools.',
  },
  {
    q: 'How does pricing and onboarding work?',
    a: 'The Executive Portfolio plan includes one-time onboarding setup, a predictable monthly subscription, and a generous monthly AI message allowance with transparent per-message overage pricing.',
  },
  {
    q: 'What happens if I reach my monthly AI message allowance?',
    a: 'Usage counters inside your Profile and Analytics pages track consumption in real time. You can continue working seamlessly with optional overage billing once live billing is enabled for your account.',
  },
  {
    q: 'How quickly can my team get started?',
    a: 'Click Get Started to explore the full interactive workspace immediately with sample data, or sign in with Google to initialize your own private cloud organization.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchWorkspace,
  onSignIn,
  onOpenWidgetDemo,
}) => {
  const [activeDemo, setActiveDemo] = useState<DemoTab>('chat');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [pricing, setPricing] = useState(DEFAULT_PRICING_CONFIG);
  const [widgetReply, setWidgetReply] = useState<string>(
    'Yes! Oak Street House ($450,000) is currently available for private viewings. Would you like to book a tour this week?'
  );

  // Sync live pricing configuration from server when available
  useEffect(() => {
    let active = true;
    fetch('/api/pricing')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.pricing) {
          setPricing(data.pricing);
        }
      })
      .catch(() => {
        // Keep default fallback pricing
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen est-ambient-bg text-[#111318] flex flex-col">
      {/* 3-Zone Translucent Glass Header */}
      <header className="sticky top-0 z-30 glass-nav border-b">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0"
          >
            ESTSETUP
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#4E5663]">
            <a href="#demo" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#features" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#security" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
            <a href="#pricing" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 text-xs font-medium text-[#111318] border border-[#D5DAE2] bg-white/80 rounded-xl hover:bg-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Login
            </button>
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* 1. HERO SECTION */}
      <section id="top" className="relative overflow-hidden border-b border-[#E6EAF0]">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 pt-16 pb-20 lg:pt-24 lg:pb-28 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 animate-reveal-up">
            <p className="text-xs font-semibold tracking-widest uppercase text-[#0F766E]">
              Real Estate AI Workspace
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight text-[#111318] leading-[1.06]">
              Your Real Estate Business. Managed Through Conversation.
            </h1>
            <p className="text-base text-[#4E5663] leading-relaxed max-w-xl">
              Tell ESTSETUP what happened in plain language—close deals, update listing prices, capture buyer leads, and manage multi-photo property portfolios inside one calm, multi-tenant workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onLaunchWorkspace}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium bg-[#111318] text-white rounded-2xl hover:bg-[#262B35] shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <a
                href="#demo"
                className="px-6 py-3.5 text-sm font-medium border border-[#D5DAE2] text-[#111318] bg-white/80 rounded-2xl hover:bg-white transition-all cursor-pointer whitespace-nowrap"
              >
                Explore Platform
              </a>
            </div>
            <p className="text-xs text-[#6E7785] pt-1">
              Groq primary · OpenRouter automatic fallback · Audit-logged actions
            </p>
          </div>

          {/* Animated Frosted Product Preview */}
          <div className="lg:col-span-6 relative">
            <div className="glass-surface rounded-3xl p-5 sm:p-6 space-y-4 animate-float-gentle">
              <div className="flex items-center justify-between text-xs text-[#6E7785] border-b border-[#ECEEF2] pb-3">
                <span className="font-medium text-[#111318]">ESTSETUP · Live Workspace Preview</span>
                <span className="font-mono text-[11px] tabular-nums">3 active updates</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-stretch">
                <div className="sm:col-span-2 rounded-2xl overflow-hidden border border-[#ECEEF2] bg-white flex flex-col">
                  <div className="aspect-[4/3] w-full overflow-hidden">
                    <PropertyImage
                      src={SEED_IMAGES.oakStreet}
                      alt="Oak Street House"
                      priority
                      className="w-full h-full"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="text-xs font-semibold text-[#111318] truncate">Oak Street House</p>
                    <p className="font-mono text-xs text-[#0F766E] font-medium tabular-nums">$450,000</p>
                    <p className="text-[10px] text-[#6E7785]">Sold · Fully Paid</p>
                  </div>
                </div>

                <div className="sm:col-span-3 flex flex-col justify-between gap-3">
                  <div className="bg-[#111318] text-white rounded-2xl px-4 py-3 text-xs leading-relaxed">
                    “Oak Street house sold for $450,000. Full payment received.”
                  </div>
                  <div className="bg-white/90 border border-[#E6EAF0] rounded-2xl px-4 py-3 text-xs space-y-2">
                    <p className="text-[#111318] leading-relaxed">
                      Confirmed: <span className="font-semibold">Oak Street House</span> marked as <span className="font-semibold text-[#0F766E]">Sold</span> ($450,000, Fully Paid). Sale transaction recorded in ledger.
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#0F766E] font-medium">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Portfolio &amp; monthly revenue updated</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-[#F4F6F9] px-3 py-2">
                      <p className="text-[#6E7785]">Portfolio Value</p>
                      <p className="font-mono font-semibold text-[#111318] tabular-nums">$4.12M</p>
                    </div>
                    <div className="rounded-xl bg-[#F4F6F9] px-3 py-2">
                      <p className="text-[#6E7785]">This Month</p>
                      <p className="font-mono font-semibold text-[#0F766E] tabular-nums">+$450k</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE PRODUCT DEMONSTRATION */}
      <section id="demo" className="max-w-6xl mx-auto px-4 lg:px-8 py-20 space-y-10 w-full">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#6E7785]">
            Interactive Product Tour
          </p>
          <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#111318]">
            One connected workspace, built around speed.
          </h2>
          <p className="text-sm text-[#4E5663]">
            Switch between core modules to see how conversations drive real database updates.
          </p>
        </div>

        {/* Segmented Switcher */}
        <div className="flex justify-center">
          <div className="inline-flex flex-wrap justify-center gap-1 p-1.5 glass-surface rounded-2xl">
            {DEMO_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeDemo === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDemo(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111318] text-white shadow-sm'
                      : 'text-[#4E5663] hover:text-[#111318] hover:bg-white/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Demo Stage */}
        <div className="glass-surface rounded-3xl p-6 lg:p-10 animate-panel-in" key={activeDemo}>
          {activeDemo === 'chat' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
              <div className="space-y-4">
                <h3 className="font-display text-2xl font-semibold text-[#111318]">
                  Execute real operations by typing naturally
                </h3>
                <p className="text-sm text-[#4E5663] leading-relaxed">
                  Stop digging through spreadsheet columns. Ask for total portfolio value, create new buyer leads, update prices, or record payments—every mutation validates against your live records first.
                </p>
                <ul className="space-y-2 text-xs text-[#4E5663]">
                  {[
                    'Multi-conversation chat history persisted across sessions',
                    'Confirmation gating before financial or destructive changes',
                    'Automatic OpenRouter failover if the primary provider hiccups',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-white/90 border border-[#E6EAF0] rounded-2xl p-5 space-y-3">
                <div className="bg-[#111318] text-white rounded-2xl px-4 py-2.5 text-xs ml-auto max-w-[85%]">
                  Change Green Villa price to $350,000.
                </div>
                <div className="bg-[#F5F6F8] border border-[#E6EAF0] rounded-2xl px-4 py-3 text-xs space-y-2 max-w-[92%]">
                  <p className="text-[#111318]">
                    Confirmation required: update <span className="font-semibold">Green Villa</span> price to <span className="font-mono font-semibold">$350,000</span>.
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-lg bg-[#111318] text-white text-[11px] font-medium">
                      Confirm &amp; update
                    </span>
                    <span className="px-3 py-1 rounded-lg border border-[#D5DAE2] bg-white text-[11px] text-[#4E5663]">
                      Cancel
                    </span>
                  </div>
                </div>
                <div className="bg-[#111318] text-white rounded-2xl px-4 py-2.5 text-xs ml-auto max-w-[85%]">
                  Create a new lead for John.
                </div>
                <div className="bg-[#F5F6F8] border border-[#E6EAF0] rounded-2xl px-4 py-2.5 text-xs text-[#0F766E] font-medium max-w-[88%]">
                  Saved: Buyer lead “John” added to your Leads pipeline.
                </div>
              </div>
            </div>
          )}

          {activeDemo === 'portfolio' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {[
                { name: 'Green Villa', price: '$685,000', status: 'Available', photos: 6, img: SEED_IMAGES.greenVilla },
                { name: 'Harbor Loft', price: '$520,000', status: 'Reserved', photos: 4, img: SEED_IMAGES.harborLoft },
                { name: 'Skyline Penthouse', price: '$1,240,000', status: 'Available', photos: 8, img: SEED_IMAGES.skylinePenthouse },
              ].map((item) => (
                <div key={item.name} className="bg-white rounded-2xl overflow-hidden border border-[#E6EAF0]">
                  <div className="aspect-[4/3] w-full overflow-hidden">
                    <PropertyImage src={item.img} alt={item.name} className="w-full h-full" />
                  </div>
                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111318] truncate">{item.name}</p>
                      <span className="text-[11px] font-mono text-[#6E7785]">{item.photos} photos</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#111318] tabular-nums">{item.price}</span>
                      <span className={item.status === 'Reserved' ? 'text-[#B45309] font-medium' : 'text-[#0F766E] font-medium'}>
                        {item.status}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeDemo === 'status' && (
            <div className="max-w-2xl mx-auto space-y-3">
              {[
                { name: 'Oak Street House', before: 'Reserved', after: 'Sold', meta: 'Updated via AI Chat · Fully Paid', tone: 'text-[#0F766E]' },
                { name: 'Cedar Duplex', before: 'Available', after: 'Reserved', meta: 'Deposit $25,000 logged · Wire', tone: 'text-[#B45309]' },
                { name: '25 Lake Road', before: 'New', after: 'Available', meta: 'Added via AI Chat · $200,000', tone: 'text-[#111318]' },
              ].map((row) => (
                <div key={row.name} className="bg-white border border-[#E6EAF0] rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#111318]">{row.name}</p>
                    <p className="text-xs text-[#6E7785]">{row.meta}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="text-[#86909C]">{row.before}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#CBD2DB]" />
                    <span className={`font-semibold ${row.tone}`}>{row.after}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeDemo === 'analytics' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Portfolio', value: '$4.12M', note: 'Across active & closed units' },
                { label: 'Monthly Revenue', value: '$450,000', note: 'Computed from sold ledger' },
                { label: 'Active Listings', value: '4 Available', note: 'Synced with public bot' },
                { label: 'Open Receivables', value: '$145,000', note: 'Tracked automatically' },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-white border border-[#E6EAF0] rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#6E7785]">{kpi.label}</p>
                  <p className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</p>
                  <p className="text-[11px] text-[#86909C]">{kpi.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. FEATURES (8 items) */}
      <section id="features" className="border-y border-[#E6EAF0] bg-white/55">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-20 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold tracking-widest uppercase text-[#6E7785]">
              Capabilities
            </p>
            <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#111318]">
              Everything needed to run a modern brokerage.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="glass-surface rounded-2xl p-6 space-y-3 hover:shadow-md transition-shadow"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#F1F3F6] text-[#111318] flex items-center justify-center">
                    <Icon className="w-[18px] h-[18px] stroke-[1.75]" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#111318]">{f.title}</h3>
                  <p className="text-xs text-[#4E5663] leading-relaxed">{f.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. HOW IT WORKS */}
      <section className="max-w-6xl mx-auto px-4 lg:px-8 py-20 space-y-12 w-full">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#6E7785]">
            How It Works
          </p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
            Three simple steps to clarity.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {STEPS.map((item) => (
            <div key={item.step} className="glass-surface rounded-2xl p-6 space-y-3">
              <span className="font-mono text-xs font-semibold text-[#0F766E]">{item.step}</span>
              <h3 className="font-display text-lg font-semibold text-[#111318]">{item.title}</h3>
              <p className="text-sm text-[#4E5663] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. WEBSITE AI ASSISTANT SHOWCASE */}
      <section id="assistant" className="border-y border-[#E6EAF0] bg-white/55">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold tracking-widest uppercase text-[#0F766E]">
              Embeddable Website Bot
            </p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
              Turn anonymous website visitors into qualified viewing leads.
            </h2>
            <p className="text-sm text-[#4E5663] leading-relaxed">
              Served inside a sandboxed iframe from <span className="font-mono text-[#111318]">widget.estsetup.com</span>, your public assistant answers questions using only public listings and FAQs—never exposing private client contacts or finances.
            </p>
            <pre className="p-4 bg-[#111318] text-[#F8F9FA] rounded-2xl text-xs font-mono overflow-x-auto leading-relaxed">
{`<script
  src="https://widget.estsetup.com/embed.js"
  data-widget-id="PUBLIC_WIDGET_ID"
  async
></script>`}
            </pre>
            <button
              type="button"
              onClick={onOpenWidgetDemo}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-white border border-[#D5DAE2] text-[#111318] rounded-xl hover:bg-[#F8F9FA] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>Open live standalone widget</span>
            </button>
          </div>

          <div className="lg:col-span-6 flex justify-center">
            <div className="w-full max-w-sm glass-surface rounded-3xl overflow-hidden shadow-xl">
              <div className="bg-[#111318] text-white px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Mercer Property Concierge</p>
                  <p className="text-[11px] text-white/65">Public listings assistant</p>
                </div>
                <Bot className="w-5 h-5 text-white/80" />
              </div>
              <div className="p-4 space-y-3 bg-[#F6F7F9]">
                <div className="bg-white border border-[#E6EAF0] rounded-2xl px-3.5 py-2.5 text-xs text-[#111318]">
                  Is Oak Street House still available for a viewing?
                </div>
                <div className="bg-[#111318] text-white rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed">
                  {widgetReply}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    {
                      label: 'Book a tour',
                      reply: 'Great! Fill in your name, email, and preferred date in the inquiry form and our team will confirm promptly.',
                    },
                    {
                      label: 'Show available villas',
                      reply: 'We currently feature Green Villa ($685,000) with private garden access and modern interiors.',
                    },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setWidgetReply(chip.reply)}
                      className="px-3 py-1.5 text-[11px] font-medium bg-white border border-[#D5DAE2] text-[#111318] rounded-xl hover:border-[#111318] cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. SECURITY */}
      <section id="security" className="max-w-6xl mx-auto px-4 lg:px-8 py-20 space-y-10 w-full">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#6E7785]">
            Security &amp; Data Integrity
          </p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
            Practical safeguards built into every layer.
          </h2>
          <p className="text-sm text-[#4E5663]">
            Your business records are protected with real architectural isolation—no inflated claims, just verifiable engineering controls.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SECURITY_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="glass-surface rounded-2xl p-6 space-y-2.5">
                <Icon className="w-5 h-5 text-[#111318] stroke-[1.75]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#111318]">{item.title}</h3>
                <p className="text-xs text-[#4E5663] leading-relaxed">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. PRICING */}
      <section id="pricing" className="border-y border-[#E6EAF0] bg-white/55">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-20">
          <div className="max-w-2xl mx-auto glass-surface rounded-3xl p-8 lg:p-10 space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-widest uppercase text-[#0F766E]">
                Pricing
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#111318]">
                {pricing.planName}
              </h2>
              <p className="text-sm text-[#4E5663]">
                Simple, transparent pricing for growing real estate teams.
              </p>
            </div>

            <div className="flex flex-wrap items-baseline gap-6 border-y border-[#ECEEF2] py-6">
              <div>
                <span className="font-display text-4xl font-semibold text-[#111318] tabular-nums">
                  {formatCurrency(pricing.monthlyFee, 'USD')}
                </span>
                <span className="text-sm text-[#6E7785]"> / month</span>
              </div>
              <div className="text-sm text-[#4E5663]">
                {formatCurrency(pricing.setupFee, 'USD')} one-time onboarding setup
              </div>
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#4E5663]">
              {[
                `${pricing.includedMessages.toLocaleString()} included AI messages / month`,
                `$${pricing.overagePerMessage.toFixed(2)} per additional message`,
                'Up to 10 photos per property & gallery',
                'Embeddable Website AI Bot & lead sync',
                'Owner, Admin & Agent role access',
                'Audit logs & automatic AI failover',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                className="px-6 py-3 text-sm font-medium bg-[#111318] text-white rounded-2xl hover:bg-[#262B35] cursor-pointer"
              >
                Get Started
              </button>
              <button
                type="button"
                onClick={onLaunchWorkspace}
                className="px-5 py-3 text-sm font-medium border border-[#D5DAE2] text-[#111318] bg-white rounded-2xl hover:bg-[#F8F9FA] cursor-pointer"
              >
                Explore live demo
              </button>
            </div>

            <p className="text-xs text-[#6E7785]">
              Online payment gateway processing (such as Stripe) is planned for production rollout; no payments are collected in this preview.
            </p>
          </div>
        </div>
      </section>

      {/* 8. FAQ ACCORDION */}
      <section id="faq" className="max-w-3xl mx-auto px-4 lg:px-8 py-20 space-y-8 w-full">
        <div className="text-center space-y-2">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#6E7785]">FAQ</p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
            Common questions
          </h2>
        </div>

        <div className="glass-surface rounded-3xl divide-y divide-[#ECEEF2] overflow-hidden">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-white/60 transition-colors cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#111318]">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#6E7785] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-[#4E5663] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 9. FINAL CTA */}
      <section className="max-w-6xl mx-auto px-4 lg:px-8 pb-20 w-full">
        <div className="rounded-3xl bg-[#111318] text-white px-6 py-14 sm:px-12 sm:py-16 text-center space-y-6 shadow-2xl">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
            Run Your Real Estate Business Smarter.
          </h2>
          <p className="text-sm text-white/75 max-w-xl mx-auto leading-relaxed">
            Replace scattered spreadsheets and manual status updates with one conversational, multi-tenant operating system.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium bg-white text-[#111318] rounded-2xl hover:bg-[#F3F4F6] cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto glass-nav border-t">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#6E7785]">
          <div>
            <span className="font-display font-bold text-[#111318]">ESTSETUP</span>
            <span className="mx-2">·</span>
            <span>support@estsetup.com</span>
          </div>
          <div>Manage Your Business Through Conversation · Real Estate First</div>
        </div>
      </footer>
    </div>
  );
};
