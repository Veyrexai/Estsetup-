import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Globe,
  HeartPulse,
  KeyRound,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { DEFAULT_PRICING_CONFIG } from '../lib/pricing';
import { formatCurrency } from '../lib/businessLogic';
import { SEED_IMAGES } from '../data/seedData';
import { PropertyImage } from './PropertyImage';
import { useRevealOnScroll } from '../hooks/useRevealOnScroll';

const HERO_ESTATE_IMAGE = '/src/assets/images/hero_estsetup_estate_1798806792995.jpg';

interface LandingPageProps {
  onLaunchWorkspace: () => void;
  onSignIn: () => void;
  onOpenWidgetDemo: () => void;
  onOpenSiteDemo: () => void;
}

type ShowcaseTab = 'website' | 'dashboard' | 'portfolio' | 'leads' | 'assistant';

const SHOWCASE_TABS: Array<{
  id: ShowcaseTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'website', label: 'Property Website', icon: Globe },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'portfolio', label: 'Properties', icon: Building2 },
  { id: 'leads', label: 'Leads', icon: UserPlus },
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquare },
];

const HOW_IT_WORKS = [
  {
    step: '01.',
    title: 'Create your agency workspace',
    body: 'Set up your real estate organization with role-based permissions for owners, admins, and agents.',
  },
  {
    step: '02.',
    title: 'Add properties & upload galleries',
    body: 'Attach up to 10 compressed photos per listing, assign a cover photograph, and specify pricing and room specs.',
  },
  {
    step: '03.',
    title: 'Publish your property website',
    body: 'Customize your brand color, headline, domain slug, and SEO metadata—linked directly to live inventory.',
  },
  {
    step: '04.',
    title: 'Capture buyers 24/7 with AI',
    body: 'Visitors filter listings by budget, compare homes side-by-side, and request private viewings into your pipeline.',
  },
  {
    step: '05.',
    title: 'Track deals & financial reports',
    body: 'Record reservations or full closings naturally via chat or ledger—and download formatted CSV or PDF statements.',
  },
];

const SECURITY_ITEMS = [
  {
    icon: Layers,
    title: 'Multi-tenant isolation',
    body: 'Every brokerage operates in its own isolated organization namespace so properties, leads, and ledgers never cross.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-based access control',
    body: 'Verified membership checks and Firestore security rules enforce owner, admin, and agent boundaries.',
  },
  {
    icon: Lock,
    title: 'Public vs. private separation',
    body: 'Your public site and AI sales assistant receive only Available and Reserved listings—never Sold records or payouts.',
  },
  {
    icon: KeyRound,
    title: 'Confirmation-gated AI',
    body: 'Inference runs server-side while consequential updates always show an explicit confirmation review before saving.',
  },
];

const FAQS = [
  {
    q: 'Do I receive my own public property website with ESTSETUP?',
    a: 'Yes. Every workspace includes a customizable Branded Property Website where buyers browse Available and Reserved listings, filter by budget or bedrooms, view photo galleries, chat with your AI Sales Assistant, and submit viewing inquiries.',
  },
  {
    q: 'Can the AI Sales Assistant compare properties and answer budget questions?',
    a: 'Yes. Visitors can ask natural questions like "Show available houses under $600k" or "Compare Harbor Loft and Oak Street House" and get answers grounded solely in your live public listings and FAQs.',
  },
  {
    q: 'How do natural-language operations work inside the business dashboard?',
    a: 'Inside AI Assistant, type updates such as "Add a new three-bedroom house in Kandy for 25 million" or "Oak Street house sold. Full payment received." Consequential changes show a clear confirmation card before updating your portfolio and sales ledger.',
  },
  {
    q: 'What happens to sold properties on my public website?',
    a: 'When a property is marked Sold—either via AI Assistant or in My Properties—it is automatically excluded from your public website projection and a corresponding sale entry is synced in your Sales ledger.',
  },
  {
    q: 'How many photos can I upload per property?',
    a: 'Up to 10 JPG, PNG, or WebP images per listing from desktop or mobile gallery/camera. Photos are compressed client-side, one cover image appears on portfolio cards, and clicking opens a full carousel lightbox.',
  },
  {
    q: 'Can I still embed the AI assistant onto an existing external website?',
    a: 'Yes. Every assistant includes a single embed script tag and domain allowlist under Website Chatbots and Embed Script, so you can run both your ESTSETUP property site and an existing domain together.',
  },
];

const RevealSection: React.FC<{
  id?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ id, className = '', children }) => {
  const { ref, visible } = useRevealOnScroll<HTMLElement>(0.06);
  return (
    <section
      id={id}
      ref={ref}
      className={`reveal-on-scroll ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </section>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchWorkspace,
  onSignIn,
  onOpenWidgetDemo,
  onOpenSiteDemo,
}) => {
  const [activeShowcase, setActiveShowcase] = useState<ShowcaseTab>('website');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pricing, setPricing] = useState(DEFAULT_PRICING_CONFIG);
  const [widgetReply, setWidgetReply] = useState<string>(
    'We currently have Oak Street House ($450,000 · 4 BR) and Green Villa ($385,000 · 3 BR) ready for private tours. Would you like a side-by-side comparison?'
  );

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
        // Keep default pricing fallback
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111318] flex flex-col">
      {/* Sticky 3-Zone Frosted Header */}
      <header className="sticky top-0 z-30 glass-nav border-b border-[#E4E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-[15px] font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0"
          >
            ESTSETUP
          </a>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#4E5663]" aria-label="Primary">
            <a href="#capabilities" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#showcase" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#pricing" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="hidden sm:inline-flex px-3.5 py-2 text-xs font-medium text-[#111318] border border-[#D4D9E1] bg-white rounded-lg hover:bg-[#F8F9FB] transition-colors whitespace-nowrap shrink-0"
            >
              Login
            </button>
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#232833] transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg border border-[#E4E7EB] bg-white text-[#111318]"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-[#E4E7EB] bg-white px-4 py-4 space-y-2">
            {[
              { href: '#capabilities', label: 'Capabilities' },
              { href: '#how-it-works', label: 'Workflow' },
              { href: '#showcase', label: 'Platform' },
              { href: '#pricing', label: 'Pricing' },
              { href: '#faq', label: 'FAQ' },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileNavOpen(false)}
                className="block py-2 text-sm font-medium text-[#4E5663] hover:text-[#111318]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onSignIn();
              }}
              className="w-full mt-2 py-2.5 text-xs font-medium border border-[#D4D9E1] rounded-lg text-[#111318]"
            >
              Login to Workspace
            </button>
          </div>
        )}
      </header>

      {/* 1. ARCHITECTURAL EDITORIAL HERO */}
      <section id="top" className="border-b border-[#E4E7EB] bg-white">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#0F766E]">
                Real Estate Business Operating System
              </p>
              <h1
                className="font-display font-semibold tracking-tight text-[#111318] leading-[1.06]"
                style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)' }}
              >
                Your Entire Real Estate Business. One Intelligent Platform.
              </h1>
              <p className="text-[15px] text-[#4E5663] leading-relaxed">
                Showcase properties on a custom branded website, manage multi-photo inventory, capture qualified buyer inquiries 24/7, and close sales with conversational AI operations.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLaunchWorkspace}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium bg-[#111318] text-white rounded-xl hover:bg-[#232833] transition-colors whitespace-nowrap"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenSiteDemo}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium border border-[#D4D9E1] text-[#111318] bg-white rounded-xl hover:bg-[#F8F9FB] transition-colors whitespace-nowrap"
              >
                <Globe className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                <span>Preview Property Website</span>
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E7785]">
              <span>Branded storefront</span>
              <span aria-hidden="true">·</span>
              <span>AI sales concierge</span>
              <span aria-hidden="true">·</span>
              <span>Financial ledger &amp; PDF exports</span>
            </div>
          </div>

          {/* Dominant Visual Anchor: 16:9 Architectural Residence + Live Command Proof */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="relative rounded-2xl overflow-hidden border border-[#E4E7EB] bg-[#111318] flex-1 min-h-[320px] sm:min-h-[420px]">
              <img
                src={HERO_ESTATE_IMAGE}
                alt="Contemporary glass and limestone luxury residence at dusk"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12]/85 via-[#0B0D12]/20 to-transparent" />

              <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-7 rounded-xl bg-white/95 backdrop-blur-md border border-white/80 p-3.5 sm:p-4 space-y-2 shadow-lg">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#6E7785]">
                    <span className="font-medium text-[#111318]">AI Operations Command</span>
                    <span className="font-mono text-[#0F766E] tabular-nums">Verified</span>
                  </div>
                  <p className="text-xs text-[#111318] leading-snug font-medium">
                    “Oak Street House sold for $450,000. Full payment received.”
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#0F766E]">
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Portfolio status, live storefront &amp; sales ledger updated</span>
                  </div>
                </div>

                <div className="sm:col-span-5 rounded-xl bg-[#111318]/90 backdrop-blur-md border border-white/15 p-3.5 text-white space-y-1">
                  <div className="text-[11px] text-white/65">Mercer Real Estate Group</div>
                  <div className="font-display text-lg font-semibold tabular-nums">$1,260,000</div>
                  <div className="text-[11px] text-white/80">Closed sales volume · 6 active assets</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. ASYMMETRIC CAPABILITIES BENTO GRID */}
      <RevealSection id="capabilities" className="scroll-mt-16 border-b border-[#E4E7EB] bg-[#F5F6F8]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-24 space-y-10">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium text-[#0F766E]">Platform Capabilities</p>
            <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#111318]">
              Every layer of your brokerage connected in one workspace.
            </h2>
            <p className="text-sm text-[#4E5663] leading-relaxed">
              Replace scattered spreadsheets, static brochure websites, and disconnected chat widgets with a unified system built for property sales.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
            {/* Marquee Card 1: Span 4 */}
            <div className="md:col-span-4 rounded-2xl bg-white border border-[#E4E7EB] p-6 sm:p-7 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              <div className="sm:col-span-7 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#F5F6F8] border border-[#E4E7EB] text-[#111318] flex items-center justify-center">
                  <Globe className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#111318]">
                  Branded Property Websites
                </h3>
                <p className="text-xs sm:text-sm text-[#4E5663] leading-relaxed">
                  Publish your agency’s public listing portal with custom typography, brand colors, domain routing, SEO tags, and automatic exclusion of Sold properties.
                </p>
                <div className="pt-1 text-xs text-[#6E7785] font-mono">
                  mercer-real-estate.estsetup.com
                </div>
              </div>
              <div className="sm:col-span-5 rounded-xl overflow-hidden border border-[#E4E7EB] bg-[#F8F9FB]">
                <div className="aspect-[4/3]">
                  <PropertyImage
                    src={SEED_IMAGES.skylinePenthouse}
                    alt="Skyline Penthouse preview"
                    className="w-full h-full"
                  />
                </div>
                <div className="px-3 py-2.5 bg-white flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111318] truncate">Skyline Penthouse</span>
                  <span className="font-mono font-semibold text-[#0F766E] tabular-nums">$890,000</span>
                </div>
              </div>
            </div>

            {/* Card 2: Span 2 */}
            <div className="md:col-span-2 rounded-2xl bg-white border border-[#E4E7EB] p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
                  <Bot className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#111318]">
                  24/7 AI Sales Concierge
                </h3>
                <p className="text-xs text-[#4E5663] leading-relaxed">
                  Buyers filter properties by bedrooms or budget, compare listings, and book viewings directly inside the chat window.
                </p>
              </div>
              <div className="text-xs text-[#0F766E] font-medium">
                Grounded strictly in live public listings
              </div>
            </div>

            {/* Card 3: Span 2 */}
            <div className="md:col-span-2 rounded-2xl bg-white border border-[#E4E7EB] p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#F5F6F8] border border-[#E4E7EB] text-[#111318] flex items-center justify-center">
                  <Building2 className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#111318]">
                  10-Photo Portfolio Vault
                </h3>
                <p className="text-xs text-[#4E5663] leading-relaxed">
                  Upload up to 10 compressed photos per listing from desktop or mobile camera, assign cover photography, and track Available, Reserved, and Sold statuses.
                </p>
              </div>
              <div className="text-xs text-[#6E7785]">JPG · PNG · WebP optimization</div>
            </div>

            {/* Marquee Card 4: Span 4 */}
            <div className="md:col-span-4 rounded-2xl bg-white border border-[#E4E7EB] p-6 sm:p-7 flex flex-col justify-between space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 max-w-lg">
                  <div className="w-9 h-9 rounded-lg bg-[#F5F6F8] border border-[#E4E7EB] text-[#111318] flex items-center justify-center">
                    <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#111318]">
                    Natural-Language Operations &amp; Financial Ledger
                  </h3>
                  <p className="text-xs sm:text-sm text-[#4E5663] leading-relaxed">
                    Instruct the assistant to add listings, record deposits, or close sales in plain English. Every consequential mutation confirms with you first, updates revenue metrics, and exports cleanly to CSV or PDF.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#F0F2F5] text-xs">
                <div>
                  <div className="text-[#6E7785]">Sold Volume</div>
                  <div className="font-mono font-semibold text-[#111318] tabular-nums mt-0.5">$2,190,000</div>
                </div>
                <div>
                  <div className="text-[#6E7785]">Deposits Tracked</div>
                  <div className="font-mono font-semibold text-[#0F766E] tabular-nums mt-0.5">$50,000</div>
                </div>
                <div>
                  <div className="text-[#6E7785]">Audit Reports</div>
                  <div className="font-medium text-[#111318] mt-0.5">CSV &amp; PDF</div>
                </div>
              </div>
            </div>

            {/* Card 5: Span 3 */}
            <div className="md:col-span-3 rounded-2xl bg-white border border-[#E4E7EB] p-6 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <UserPlus className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-[#111318]">
                  Buyer &amp; Seller Inquiry Pipeline
                </h3>
              </div>
              <p className="text-xs text-[#4E5663] leading-relaxed">
                Unify website viewing requests, chatbot conversations, and direct referrals with stage tracking, preferred tour dates, and advisor assignment.
              </p>
            </div>

            {/* Card 6: Span 3 */}
            <div className="md:col-span-3 rounded-2xl bg-white border border-[#E4E7EB] p-6 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <HeartPulse className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-[#111318]">
                  Proactive Business Care Audits
                </h3>
              </div>
              <p className="text-xs text-[#4E5663] leading-relaxed">
                Continuous workspace checks spot unfollowed leads, incomplete listings, or missing contact details and connect directly to consultation scheduling.
              </p>
            </div>
          </div>
        </div>
      </RevealSection>

      {/* 3. EDITORIAL NUMBERED WORKFLOW */}
      <RevealSection id="how-it-works" className="scroll-mt-16 bg-white border-b border-[#E4E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-4 space-y-3 lg:sticky lg:top-24">
            <p className="text-xs font-medium text-[#0F766E]">Workflow</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
              From workspace setup to closing deals in five steps.
            </h2>
            <p className="text-sm text-[#4E5663] leading-relaxed">
              Designed for busy agents and brokerage owners—no technical setup or complex CRM administration required.
            </p>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#E4E7EB] border-y border-[#E4E7EB]">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="py-5 sm:py-6 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline"
              >
                <div className="sm:col-span-2 font-mono text-sm font-semibold text-[#0F766E] tabular-nums">
                  {item.step}
                </div>
                <div className="sm:col-span-4 font-display text-sm sm:text-base font-semibold text-[#111318]">
                  {item.title}
                </div>
                <div className="sm:col-span-6 text-xs sm:text-sm text-[#4E5663] leading-relaxed">
                  {item.body}
                </div>
              </div>
            ))}
          </div>
        </div>
      </RevealSection>

      {/* 4. INTERACTIVE PLATFORM SHOWCASE (5 TABS) */}
      <RevealSection id="showcase" className="scroll-mt-16 border-b border-[#E4E7EB] bg-[#F5F6F8]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-24 space-y-8 w-full">
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <p className="text-xs font-medium text-[#0F766E]">Interactive Platform Preview</p>
            <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#111318]">
              Inspect how every surface works together.
            </h2>
          </div>

          <div className="flex justify-center">
            <div className="inline-flex flex-wrap justify-center gap-1 p-1 rounded-xl bg-[#ECEEF2] border border-[#E4E7EB]">
              {SHOWCASE_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeShowcase === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveShowcase(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#111318] shadow-xs'
                        : 'text-[#4E5663] hover:text-[#111318]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="rounded-2xl bg-white border border-[#E4E7EB] p-6 lg:p-10 animate-panel-in"
            key={activeShowcase}
          >
            {activeShowcase === 'website' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <p className="text-xs font-medium text-[#0F766E]">Public Property Storefront</p>
                  <h3 className="font-display text-2xl font-semibold text-[#111318]">
                    Your branded property site, live in minutes
                  </h3>
                  <p className="text-sm text-[#4E5663] leading-relaxed">
                    Every client workspace includes a dedicated storefront at your own slug or custom domain with live budget and bedroom filters, multi-photo galleries, and an AI Sales Assistant.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onOpenSiteDemo}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#232833]"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open live demo site</span>
                    </button>
                    <button
                      type="button"
                      onClick={onLaunchWorkspace}
                      className="px-4 py-2.5 text-xs font-medium border border-[#D4D9E1] bg-white text-[#111318] rounded-lg hover:bg-[#F8F9FB]"
                    >
                      Customize yours
                    </button>
                  </div>
                </div>
                <div className="lg:col-span-7 rounded-xl border border-[#E4E7EB] bg-[#F8F9FB] overflow-hidden">
                  <div className="px-4 py-2.5 bg-white border-b border-[#E4E7EB] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111318]">Mercer Real Estate</span>
                    <span className="font-mono text-[11px] text-[#6E7785]">/site/mercer-real-estate</span>
                  </div>
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { name: 'Green Villa', meta: '3 BR · 3 BA · Austin, TX', price: '$385,000', img: SEED_IMAGES.greenVilla },
                      { name: 'Harbor Loft 102', meta: '2 BR · 2 BA · Seattle, WA', price: '$620,000', img: SEED_IMAGES.harborLoft },
                    ].map((card) => (
                      <div key={card.name} className="bg-white border border-[#E4E7EB] rounded-xl overflow-hidden">
                        <div className="aspect-[16/10] w-full overflow-hidden">
                          <PropertyImage src={card.img} alt={card.name} className="w-full h-full" />
                        </div>
                        <div className="p-3 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#111318] truncate">{card.name}</span>
                            <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums shrink-0">
                              {card.price}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6E7785]">{card.meta}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeShowcase === 'dashboard' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                  {[
                    { label: 'Total properties', value: '6', note: 'Active & closed' },
                    { label: 'Available', value: '2', note: '$1.07M listed' },
                    { label: 'Reserved', value: '1', note: '$50,000 deposit' },
                    { label: 'Sold', value: '3', note: '$2.14M closed' },
                    { label: 'Active leads', value: '4', note: 'Site & AI synced' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-[#F8F9FB] border border-[#E4E7EB] rounded-xl p-4 space-y-1">
                      <p className="text-xs text-[#6E7785]">{kpi.label}</p>
                      <p className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</p>
                      <p className="text-[11px] text-[#6E7785]">{kpi.note}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[#4E5663]">
                  Overview combines real-time inventory metrics, monthly portfolio growth, Business Care priorities, and direct storefront controls.
                </p>
              </div>
            )}

            {activeShowcase === 'portfolio' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {[
                  { name: 'Oak Street House', specs: '4 BR · 3 BA · Palo Alto', price: '$450,000', status: 'Available', photos: 6, img: SEED_IMAGES.oakStreet },
                  { name: 'Green Villa', specs: '3 BR · 3 BA · Austin', price: '$385,000', status: 'Reserved', photos: 5, img: SEED_IMAGES.greenVilla },
                  { name: 'Cedar Ridge Duplex', specs: '4 BR · 3 BA · Portland', price: '$540,000', status: 'Sold', photos: 8, img: SEED_IMAGES.cedarDuplex },
                ].map((item) => (
                  <div key={item.name} className="bg-[#F8F9FB] rounded-xl overflow-hidden border border-[#E4E7EB]">
                    <div className="aspect-[4/3] w-full overflow-hidden">
                      <PropertyImage src={item.img} alt={item.name} className="w-full h-full" />
                    </div>
                    <div className="p-4 bg-white space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#111318] truncate">{item.name}</p>
                        <span className="text-[11px] font-mono text-[#6E7785] shrink-0">{item.photos} photos</span>
                      </div>
                      <p className="text-xs text-[#6E7785]">{item.specs}</p>
                      <div className="flex items-center justify-between text-xs pt-1">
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

            {activeShowcase === 'leads' && (
              <div className="max-w-3xl mx-auto divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
                {[
                  { buyer: 'Claire Bennett', interest: 'Harbor Loft 102 · Waterfront viewing requested', source: 'Website Bot', stage: 'Viewing Scheduled' },
                  { buyer: 'John Carter', interest: 'Oak Street House · Pre-approved 30-day close', source: 'Direct Inquiry', stage: 'Offer Made' },
                  { buyer: 'Omar Al-Mansoor', interest: 'Multi-unit duplex & retail assets · $1.2M budget', source: 'Website Bot', stage: 'New' },
                ].map((lead) => (
                  <div key={lead.buyer} className="bg-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#111318]">{lead.buyer}</p>
                      <p className="text-xs text-[#6E7785]">{lead.interest}</p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-[#6E7785]">{lead.source}</span>
                      <span className="px-2.5 py-1 rounded-md bg-[#F3F4F6] text-[#111318] font-medium">
                        {lead.stage}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeShowcase === 'assistant' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                <div className="space-y-4">
                  <h3 className="font-display text-2xl font-semibold text-[#111318]">
                    Manage listings and closings in plain language
                  </h3>
                  <p className="text-sm text-[#4E5663] leading-relaxed">
                    Create structured properties, filter available inventory by price or rooms, record payments, and ask for revenue summaries—always validated before saving.
                  </p>
                  <ul className="space-y-2 text-xs text-[#4E5663]">
                    {[
                      'Asks concise follow-up questions if any required field is missing',
                      'Reminds you to attach photography inside My Properties',
                      'Automatically syncs your Sales ledger on closing',
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-[#F8F9FB] border border-[#E4E7EB] rounded-xl p-5 space-y-3">
                  <div className="bg-[#111318] text-white rounded-xl px-4 py-2.5 text-xs ml-auto max-w-[90%]">
                    Add a new three-bedroom house in Kandy for 25 million.
                  </div>
                  <div className="bg-white border border-[#E4E7EB] rounded-xl px-4 py-3 text-xs space-y-2 max-w-[95%]">
                    <p className="text-[#111318] leading-relaxed">
                      Ready to save <span className="font-semibold">3-Bedroom House in Kandy</span> (3 BR · $25,000,000 · Available). Please confirm before updating your portfolio.
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-md bg-[#111318] text-white text-[11px] font-medium">
                        Confirm &amp; save
                      </span>
                      <span className="px-3 py-1 rounded-md border border-[#D4D9E1] bg-white text-[11px] text-[#4E5663]">
                        Cancel
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </RevealSection>

      {/* 5. INTERACTIVE WEBSITE CONCIERGE & EMBED */}
      <RevealSection id="assistant" className="scroll-mt-16 border-b border-[#E4E7EB] bg-white">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-medium text-[#0F766E]">Website Sales Concierge</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
              Convert visitors into scheduled property viewings automatically.
            </h2>
            <p className="text-sm text-[#4E5663] leading-relaxed">
              Your AI Sales Assistant runs on your hosted ESTSETUP Property Website and can also embed onto any external agency domain via <span className="font-mono text-[#111318]">widget.estsetup.com</span>.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenSiteDemo}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#232833]"
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Branded Property Site</span>
              </button>
              <button
                type="button"
                onClick={onOpenWidgetDemo}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-white border border-[#D4D9E1] text-[#111318] rounded-lg hover:bg-[#F8F9FB]"
              >
                <Bot className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                <span>Open Standalone Widget</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex justify-center">
            <div className="w-full max-w-sm rounded-2xl border border-[#E4E7EB] bg-white overflow-hidden shadow-lg">
              <div className="bg-[#111318] text-white px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Mercer AI Sales Assistant</p>
                  <p className="text-[11px] text-white/65">Live inventory &amp; viewing concierge</p>
                </div>
                <Bot className="w-5 h-5 text-white/80" aria-hidden="true" />
              </div>
              <div className="p-4 space-y-3 bg-[#F5F6F8]">
                <div className="bg-white border border-[#E4E7EB] rounded-xl px-3.5 py-2.5 text-xs text-[#111318]">
                  Which residences are available for viewing this week?
                </div>
                <div className="bg-[#111318] text-white rounded-xl px-3.5 py-2.5 text-xs leading-relaxed">
                  {widgetReply}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    {
                      label: 'Compare Oak St vs Green Villa',
                      reply:
                        'Oak Street House is $450,000 (4 BR · 3 BA, Palo Alto). Green Villa is $385,000 (3 BR · 3 BA, Austin limestone courtyard).',
                    },
                    {
                      label: 'Book a private tour',
                      reply:
                        'Share your name, email, and preferred date—your request is routed directly into our agency Leads pipeline.',
                    },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setWidgetReply(chip.reply)}
                      className="px-3 py-1.5 text-[11px] font-medium bg-white border border-[#D4D9E1] text-[#111318] rounded-lg hover:border-[#111318]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>

      {/* 6. SECURITY & TENANT ARCHITECTURE */}
      <RevealSection id="security" className="scroll-mt-16 bg-[#F5F6F8] border-b border-[#E4E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-20 space-y-8 w-full">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-[#0F766E]">Security &amp; Multi-Tenancy</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
              Strict separation between public storefronts and private ledgers.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SECURITY_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="bg-white border border-[#E4E7EB] rounded-2xl p-5 space-y-2.5">
                  <Icon className="w-5 h-5 text-[#111318] stroke-[1.75]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[#111318]">{item.title}</h3>
                  <p className="text-xs text-[#4E5663] leading-relaxed">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </RevealSection>

      {/* 7. PRICING */}
      <RevealSection id="pricing" className="scroll-mt-16 border-b border-[#E4E7EB] bg-white">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-16 lg:py-24">
          <div className="max-w-3xl mx-auto rounded-2xl border border-[#E4E7EB] bg-[#F8F9FB] p-6 sm:p-10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E4E7EB] pb-6">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#0F766E]">Transparent Plan</p>
                <h2 className="font-display text-3xl font-semibold text-[#111318]">
                  {pricing.planName}
                </h2>
                <p className="text-sm text-[#4E5663]">
                  Everything required to showcase listings, capture leads, and run your real estate operations.
                </p>
              </div>
              <div className="shrink-0">
                <span className="font-display text-4xl font-semibold text-[#111318] tabular-nums">
                  {formatCurrency(pricing.monthlyFee, 'USD')}
                </span>
                <span className="text-sm text-[#6E7785]"> / month</span>
                <div className="text-xs text-[#4E5663] mt-0.5 tabular-nums">
                  + {formatCurrency(pricing.setupFee, 'USD')} one-time setup
                </div>
              </div>
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#4E5663]">
              {[
                'Custom Branded Property Website',
                'AI Sales Assistant & embeddable widget',
                'Up to 10 compressed photos per listing',
                `${pricing.includedMessages.toLocaleString()} included AI messages / month`,
                `$${pricing.overagePerMessage.toFixed(2)} per additional AI message`,
                'CSV & PDF financial and listing exports',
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
                className="px-6 py-3 text-sm font-medium bg-[#111318] text-white rounded-xl hover:bg-[#232833]"
              >
                Get Started
              </button>
              <button
                type="button"
                onClick={onLaunchWorkspace}
                className="px-5 py-3 text-sm font-medium border border-[#D4D9E1] text-[#111318] bg-white rounded-xl hover:bg-[#F5F6F8]"
              >
                Explore live workspace
              </button>
            </div>

            <p className="text-xs text-[#6E7785]">
              Online payment processing is scheduled for production rollout; no charges are processed in this preview.
            </p>
          </div>
        </div>
      </RevealSection>

      {/* 8. FAQ ACCORDION */}
      <RevealSection id="faq" className="scroll-mt-16 max-w-3xl mx-auto px-4 lg:px-8 py-16 lg:py-24 space-y-8 w-full">
        <div className="text-center space-y-2">
          <p className="text-xs font-medium text-[#0F766E]">Questions</p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#111318]">
            Frequently asked questions
          </h2>
        </div>

        <div className="bg-white border border-[#E4E7EB] rounded-2xl divide-y divide-[#E4E7EB] overflow-hidden">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8F9FB] transition-colors"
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
      </RevealSection>

      {/* 9. FINAL CTA */}
      <section className="max-w-[1200px] mx-auto px-4 lg:px-8 pb-16 lg:pb-24 w-full">
        <div className="rounded-2xl bg-[#111318] text-white px-6 py-12 sm:px-12 sm:py-16 text-center space-y-6">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
            Run your real estate business smarter.
          </h2>
          <p className="text-sm text-white/75 max-w-xl mx-auto leading-relaxed">
            Your branded property showcase, buyer lead pipeline, sales ledger, and conversational AI manager—unified inside one platform.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onLaunchWorkspace}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-white text-[#111318] rounded-xl hover:bg-[#F3F4F6]"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenSiteDemo}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium border border-white/25 text-white rounded-xl hover:bg-white/10"
            >
              <Globe className="w-4 h-4" aria-hidden="true" />
              <span>View Property Website</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="mt-auto bg-white border-t border-[#E4E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#6E7785]">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-[#111318]">ESTSETUP</span>
            <span aria-hidden="true">·</span>
            <span>support@estsetup.com</span>
          </div>
          <div>Your Entire Real Estate Business. One Intelligent Platform.</div>
        </div>
      </footer>
    </div>
  );
};
