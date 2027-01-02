import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Bath,
  BedDouble,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Globe,
  MapPin,
  Search,
  Send,
} from 'lucide-react';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import { PropertyImage } from './PropertyImage';
import { Button, Card, EmptyState, LoadingSkeleton, StatusTag } from './ui';
import type {
  AppRoute,
  AuditLog,
  BusinessHealthReport,
  CurrencyCode,
  FinancialTransaction,
  Lead,
  Organization,
  Property,
  PropertyStatus,
  UsageMetric,
  VisitorConversation,
  WebsiteBotConfig,
  WorkspaceMode,
} from '../types/domain';
import {
  calculatePortfolioStats,
  calculatePortfolioTimeline,
  formatCompactCurrency,
  formatCurrency,
  formatRelativeDate,
  generateBusinessInsights,
} from '../lib/businessLogic';

interface HomeViewProps {
  organization: Organization;
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  websiteBots: WebsiteBotConfig[];
  visitorConversations: VisitorConversation[];
  usage: UsageMetric;
  auditLogs: AuditLog[];
  businessHealthReport?: BusinessHealthReport;
  workspaceMode: WorkspaceMode;
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onQuickPrompt: (prompt: string) => void;
  onLoadSampleData: () => void;
  onOpenPropertySite: () => void;
  onOpenCareGuide?: (initialPrompt?: string) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function extractCity(address: string): string {
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}, ${parts[parts.length - 1]}`;
  }
  return parts[0] || 'Unspecified';
}

const STATUS_TONE: Record<PropertyStatus, 'success' | 'warning' | 'neutral'> = {
  Available: 'success',
  Reserved: 'warning',
  Sold: 'neutral',
};

const ACTOR_LABEL: Record<AuditLog['actor'], string> = {
  user: 'Manual update',
  ai_groq: 'AI (Groq)',
  ai_openrouter: 'AI (OpenRouter)',
  local_preview: 'Local preview',
  website_bot: 'Website AI',
  platform_admin: 'Platform Admin',
};

type SortKey = 'name' | 'price' | 'status';

export const HomeView: React.FC<HomeViewProps> = ({
  organization,
  properties,
  leads,
  transactions,
  websiteBots,
  visitorConversations,
  auditLogs,
  businessHealthReport,
  workspaceMode,
  loading,
  onNavigate,
  onQuickPrompt,
  onLoadSampleData,
  onOpenPropertySite,
  onOpenCareGuide,
}) => {
  const [quickInput, setQuickInput] = useState('');
  const [heroIdx, setHeroIdx] = useState(0);
  const [tableSearch, setTableSearch] = useState('');
  const [tableStatus, setTableStatus] = useState<'All' | PropertyStatus>('All');
  const [tableCity, setTableCity] = useState<string>('All');
  const [sortKey, setSortKey] = useState<SortKey>('price');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const currency: CurrencyCode = organization.currency;

  const stats = useMemo(() => calculatePortfolioStats(properties), [properties]);
  const insights = useMemo(
    () => generateBusinessInsights(properties, stats, currency),
    [properties, stats, currency]
  );
  const miniTimeline = useMemo(() => calculatePortfolioTimeline(properties, 6), [properties]);

  // Real financial metrics
  const completedDeals = useMemo(
    () => transactions.filter((t) => t.status === 'Completed' && t.type === 'Sale').length,
    [transactions]
  );
  const collectedRevenue = useMemo(() => {
    const ledgerCollected = transactions
      .filter(
        (t) =>
          t.status === 'Completed' &&
          (t.type === 'Sale' || t.type === 'Reservation Deposit' || t.type === 'Installment Payment')
      )
      .reduce((sum, t) => sum + Math.max(0, t.amount), 0);
    return ledgerCollected > 0 ? ledgerCollected : stats.collectedPayments;
  }, [transactions, stats.collectedPayments]);

  const avgSaleValue = useMemo(() => {
    const sold = properties.filter((p) => p.status === 'Sold' && p.price > 0);
    if (sold.length === 0) return 0;
    return sold.reduce((sum, p) => sum + p.price, 0) / sold.length;
  }, [properties]);

  // Featured architectural hero listings (real customer properties only)
  const heroListings = useMemo(() => {
    const withPhoto = properties.filter((p) => Boolean(p.imageUrl));
    const ordered = [...withPhoto].sort((a, b) => {
      if (Boolean(b.featured) !== Boolean(a.featured)) return b.featured ? 1 : -1;
      if ((a.status === 'Available') !== (b.status === 'Available')) return a.status === 'Available' ? -1 : 1;
      return b.price - a.price;
    });
    return ordered.length > 0 ? ordered.slice(0, 5) : properties.slice(0, 3);
  }, [properties]);

  const activeHero = heroListings[heroIdx % Math.max(1, heroListings.length)] || null;

  // Inquiry count per property from real leads & bot conversations
  const inquiriesByProperty = useMemo(() => {
    const map: Record<string, number> = {};
    for (const lead of leads) {
      const key = (lead.propertyName || '').trim().toLowerCase();
      if (key) map[key] = (map[key] || 0) + 1;
    }
    for (const conv of visitorConversations) {
      const key = (conv.interestedProperty || '').trim().toLowerCase();
      if (key) map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [leads, visitorConversations]);

  // Real geographic distribution extracted from property addresses
  const locationGroups = useMemo(() => {
    const counts = new Map<string, { city: string; count: number; totalValue: number }>();
    for (const p of properties) {
      const city = extractCity(p.address);
      const prev = counts.get(city) || { city, count: 0, totalValue: 0 };
      prev.count += 1;
      prev.totalValue += p.price;
      counts.set(city, prev);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || b.totalValue - a.totalValue);
  }, [properties]);

  // Filtered & sorted property management table rows
  const tableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return properties
      .filter((p) => {
        if (tableStatus !== 'All' && p.status !== tableStatus) return false;
        if (tableCity !== 'All' && extractCity(p.address) !== tableCity) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          p.propertyType.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortKey === 'name') return a.name.localeCompare(b.name) * mult;
        if (sortKey === 'status') return a.status.localeCompare(b.status) * mult;
        return (a.price - b.price) * mult;
      });
  }, [properties, tableSearch, tableStatus, tableCity, sortKey, sortDir]);

  const toggleSort = (next: SortKey) => {
    if (sortKey === next) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(next);
      setSortDir(next === 'price' ? 'desc' : 'asc');
    }
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    if (!text) {
      onNavigate('chat');
      return;
    }
    setQuickInput('');
    onQuickPrompt(text);
  };

  const firstName = organization.ownerName.split(' ')[0] || 'there';
  const websiteConfig = organization.propertyWebsite;
  const siteSlug = websiteConfig?.slug || 'mercer-real-estate';
  const featuredBot =
    websiteBots.find((b) => b.widgetId === websiteConfig?.featuredWidgetId) || websiteBots[0];

  const maxRevBar = Math.max(1, ...miniTimeline.map((pt) => pt.revenue));

  if (loading) {
    return <LoadingSkeleton preset="dashboard" />;
  }

  return (
    <div className="space-y-6 lg:space-y-7 animate-panel-in">
      {/* Section 1: Architectural Property Hero Centerpiece + Executive Command Column */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {activeHero ? (
          <div className="lg:col-span-8 relative min-h-[320px] sm:min-h-[370px] rounded-[24px] overflow-hidden bg-[#141413] shadow-[0_18px_46px_-20px_rgba(20,20,19,0.28)] group flex flex-col justify-between">
            <PropertyImage
              src={activeHero.imageUrl}
              alt={activeHero.name}
              priority
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.025]"
            />
            <div className="absolute inset-0 glass-hero-scrim" aria-hidden="true" />

            {/* Hero Top Bar: Status + Carousel Switcher */}
            <div className="relative z-10 flex items-center justify-between gap-3 p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <span className="glass-badge-dark px-3 py-1 rounded-full text-[11px] font-medium">
                  {activeHero.status.replace('_', ' ')}
                </span>
                <span className="glass-badge-light px-3 py-1 rounded-full text-[11px] font-medium">
                  {activeHero.propertyType}
                </span>
              </div>

              {heroListings.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous featured property"
                    onClick={() =>
                      setHeroIdx((i) => (i - 1 + heroListings.length) % heroListings.length)
                    }
                    className="w-8 h-8 rounded-full glass-badge-dark inline-flex items-center justify-center hover:bg-[#141413]/80 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next featured property"
                    onClick={() => setHeroIdx((i) => (i + 1) % heroListings.length)}
                    className="w-8 h-8 rounded-full glass-badge-dark inline-flex items-center justify-center hover:bg-[#141413]/80 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* Hero Bottom Typography & Primary Action */}
            <div className="relative z-10 mt-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4 p-5 sm:p-7 pt-24 sm:pt-32">
              <div className="space-y-1.5 min-w-0 max-w-xl text-white">
                <p className="text-xs text-white/80 flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeHero.address}</span>
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-white">
                  {activeHero.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/85 pt-0.5 tabular-nums">
                  <span className="font-mono text-sm font-semibold text-white">
                    {formatCurrency(activeHero.price, currency)}
                  </span>
                  {typeof activeHero.bedrooms === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <BedDouble className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                      {activeHero.bedrooms} Beds
                    </span>
                  )}
                  {typeof activeHero.bathrooms === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <Bath className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                      {activeHero.bathrooms} Baths
                    </span>
                  )}
                  {activeHero.floorArea && <span>{activeHero.floorArea}</span>}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('portfolio')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white text-[#141413] text-xs font-medium hover:bg-[#F4F3EF] transition-colors shadow-sm"
                >
                  <span>Manage listing</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenPropertySite}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full glass-badge-dark text-xs font-medium hover:bg-[#141413]/80 transition-colors"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Live site</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            className="lg:col-span-8 min-h-[300px]"
            icon={<Building2 className="w-6 h-6" aria-hidden="true" />}
            title="Add your first property to feature here"
            description="Your highest-value active residence will take center stage with full architectural photography."
            action={
              <Button variant="primary" size="md" onClick={() => onNavigate('portfolio')}>
                Add property
              </Button>
            }
            secondaryAction={
              workspaceMode === 'cloud' ? (
                <Button variant="secondary" size="md" onClick={onLoadSampleData}>
                  Load sample portfolio
                </Button>
              ) : undefined
            }
          />
        )}

        {/* Right Executive Panel: Greeting, Quick Command & Storefront */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card padding="lg" elevated className="flex-1 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#8A6D46]">{organization.businessName}</div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] tracking-tight">
                {getGreeting()}, {firstName}
              </h2>
              <p className="text-xs text-[#52514D] leading-relaxed">
                Manage properties, buyer inquiries, appointments, and your branded storefront from one calm workspace.
              </p>
            </div>

            <form onSubmit={handleQuickSubmit} className="space-y-2.5">
              <label htmlFor="quick-update-input" className="sr-only">
                Ask AI Assistant or update a property
              </label>
              <div className="relative flex items-center">
                <input
                  id="quick-update-input"
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder="Update a sale or ask anything..."
                  className="w-full h-11 pl-4 pr-12 text-xs bg-[#F6F5F1] border border-[#141413]/[0.09] rounded-full text-[#141413] placeholder:text-[#8E8C84] focus:outline-none focus:bg-white focus:border-[#141413]"
                />
                <button
                  type="submit"
                  aria-label="Send command to AI Assistant"
                  className="absolute right-1.5 w-8 h-8 rounded-full bg-[#141413] text-white inline-flex items-center justify-center hover:bg-[#292826] transition-colors"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#76746E] px-1">
                <span className="truncate min-w-0">Storefront: /site/{siteSlug}</span>
                <button
                  type="button"
                  onClick={() => onNavigate('website')}
                  className="font-medium text-[#141413] hover:underline shrink-0 whitespace-nowrap"
                >
                  Edit site
                </button>
              </div>
            </form>
          </Card>

          {/* Compact Care Alert OR Storefront Summary */}
          {organization.carePreferences?.enableProactiveAlerts !== false &&
          businessHealthReport &&
          businessHealthReport.proactivePrompt ? (
            <Card
              padding="md"
              className="bg-[#FAF8F3] border-[#E7E1D3] space-y-3"
              aria-label="Business Care proactive notification"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    businessHealthReport.overallStatus === 'Critical'
                      ? 'text-[#B91C1C]'
                      : 'text-[#8A6D46]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[11px] font-semibold text-[#141413]">
                    Business Care · {businessHealthReport.counts.totalOpen} open
                  </div>
                  <p className="text-xs text-[#52514D] leading-snug line-clamp-2">
                    {businessHealthReport.proactivePrompt}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="primary" size="sm" onClick={() => onNavigate('health')}>
                  Review
                </Button>
                {onOpenCareGuide && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Compass className="w-3.5 h-3.5 text-[#8A6D46]" aria-hidden="true" />}
                    onClick={() => onOpenCareGuide(businessHealthReport.proactivePrompt || undefined)}
                  >
                    AI Guide
                  </Button>
                )}
              </div>
            </Card>
          ) : (
            <Card padding="md" className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#76746E]">Website AI Sales Assistant</div>
                <div className="text-sm font-semibold text-[#141413] truncate">
                  {featuredBot?.botName || 'Ready to deploy'}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                trailingIcon={<ExternalLink className="w-3 h-3" aria-hidden="true" />}
                onClick={onOpenPropertySite}
              >
                Open
              </Button>
            </Card>
          )}
        </div>
      </section>

      {/* Section 2: Compact Executive Metrics (Real Database Calculations) */}
      <section
        aria-label="Business metrics"
        className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4"
      >
        {[
          {
            label: 'Properties Sold',
            value: String(stats.soldProperties),
            detail: `${stats.soldThisMonthCount} closed this month`,
            route: 'transactions' as AppRoute,
          },
          {
            label: 'Properties Reserved',
            value: String(stats.reservedProperties),
            detail: 'Deposits / pending close',
            route: 'portfolio' as AppRoute,
          },
          {
            label: 'Collected Payments',
            value: formatCompactCurrency(collectedRevenue, currency),
            detail: `${formatCompactCurrency(stats.outstandingReceivables, currency)} outstanding`,
            route: 'transactions' as AppRoute,
            spark: true,
          },
          {
            label: 'Total Sale Value',
            value: stats.soldVolumeValue > 0 ? formatCompactCurrency(stats.soldVolumeValue, currency) : '—',
            detail: avgSaleValue > 0 ? `Avg ${formatCompactCurrency(avgSaleValue, currency)}` : 'No closed sales yet',
            route: 'analytics' as AppRoute,
          },
          {
            label: 'Completed Sales',
            value: String(completedDeals),
            detail: `${leads.filter((l) => l.stage !== 'Lost').length} active leads`,
            route: 'leads' as AppRoute,
          },
        ].map((metric) => (
          <button
            key={metric.label}
            type="button"
            onClick={() => onNavigate(metric.route)}
            className="text-left rounded-2xl bg-white/95 border border-[#141413]/[0.08] p-4 xl:p-5 shadow-[0_1px_3px_rgba(20,20,19,0.03)] hover:bg-white hover:border-[#141413]/[0.18] hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 min-w-0"
          >
            <div className="flex items-start justify-between gap-1.5 text-[11px] xl:text-xs text-[#76746E]">
              <span className="font-medium leading-snug">{metric.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#9A9891] shrink-0 mt-0.5" aria-hidden="true" />
            </div>
            <div className="flex items-end justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <div className="font-display text-2xl font-semibold text-[#141413] tracking-tight tabular-nums leading-none">
                  {metric.value}
                </div>
                <div className="mt-1.5 text-[11px] text-[#76746E] leading-snug tabular-nums">
                  {metric.detail}
                </div>
              </div>
              {metric.spark && (
                <div
                  className="hidden xl:flex items-end gap-0.5 h-7 shrink-0"
                  aria-hidden="true"
                >
                  {miniTimeline.map((pt, idx) => (
                    <span
                      key={pt.label}
                      className={`w-1.5 rounded-t-xs ${
                        idx === miniTimeline.length - 1 ? 'bg-[#141413]' : 'bg-[#D6D3CB]'
                      }`}
                      style={{ height: `${Math.max(18, Math.round((pt.revenue / maxRevBar) * 100))}%` }}
                    />
                  ))}
                </div>
              )}
            </div>
          </button>
        ))}
      </section>

      {/* Section 3: Visually Rich Property Showcase Gallery */}
      {properties.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#141413]">
                Property Showcase
              </h2>
              <p className="text-xs text-[#76746E] mt-0.5">
                Curated view of your active and recent portfolio listings
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#141413] hover:text-[#8A6D46] transition-colors whitespace-nowrap"
            >
              <span>View all ({properties.length})</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex lg:grid lg:grid-cols-4 gap-4 overflow-x-auto pb-2 lg:pb-0 snap-x snap-mandatory">
            {properties.slice(0, 4).map((p) => (
              <article
                key={p.id}
                className="min-w-[270px] sm:min-w-[300px] lg:min-w-0 snap-start rounded-2xl bg-white/95 border border-[#141413]/[0.08] overflow-hidden shadow-[0_1px_3px_rgba(20,20,19,0.03)] hover:border-[#141413]/[0.18] hover:-translate-y-0.5 transition-all duration-200 flex flex-col group"
              >
                <div className="relative aspect-[16/10] bg-[#ECEAE4] overflow-hidden">
                  <PropertyImage
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="glass-badge-light px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#76746E]">
                      <span>{p.propertyType}</span>
                      {p.published === false && <span className="text-[#8A6D46]">Private</span>}
                    </div>
                    <h3 className="font-display text-sm font-semibold text-[#141413] truncate">
                      {p.name}
                    </h3>
                    <p className="text-xs text-[#76746E] truncate flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{p.address}</span>
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[#141413]/[0.06] flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-[#141413] tabular-nums">
                      {formatCurrency(p.price, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('portfolio')}
                      className="text-xs font-medium text-[#52514D] hover:text-[#141413] inline-flex items-center gap-1"
                    >
                      <span>Manage</span>
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Section 4: Split — Property Management Table + Geographic Location Breakdown */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Card padding="none" className="xl:col-span-8 overflow-hidden">
          <div className="p-5 border-b border-[#141413]/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413]">
                Property Management
              </h2>
              <p className="text-xs text-[#76746E] mt-0.5">
                {tableRows.length} of {properties.length} listings shown
                {tableCity !== 'All' ? ` in ${tableCity}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#8B8982] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Filter properties..."
                  aria-label="Filter property table"
                  className="h-9 pl-8 pr-3 w-44 sm:w-48 text-xs bg-[#F6F5F1] border border-[#141413]/[0.09] rounded-full text-[#141413] placeholder:text-[#8B8982] focus:outline-none focus:bg-white focus:border-[#141413]"
                />
              </div>
              <select
                value={tableStatus}
                onChange={(e) => setTableStatus(e.target.value as 'All' | PropertyStatus)}
                aria-label="Filter by status"
                className="h-9 pl-3 pr-7 text-xs bg-white border border-[#141413]/[0.11] rounded-full text-[#141413] focus:outline-none focus:border-[#141413]"
              >
                <option value="All">All statuses</option>
                <option value="Available">Available</option>
                <option value="Reserved">Reserved</option>
                <option value="Sold">Sold</option>
              </select>
              {tableCity !== 'All' && (
                <button
                  type="button"
                  onClick={() => setTableCity('All')}
                  className="h-9 px-3 text-xs font-medium rounded-full bg-[#141413] text-white"
                >
                  Clear city ×
                </button>
              )}
            </div>
          </div>

          {tableRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#76746E]">
              No properties match the active filters.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#141413]/[0.06] text-[11px] font-medium text-[#76746E] bg-[#FAF9F6]">
                      <th className="py-3 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-[#141413]"
                        >
                          Property
                          <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Location</th>
                      <th className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('price')}
                          className="inline-flex items-center gap-1 hover:text-[#141413]"
                        >
                          Price
                          <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right">Inquiries</th>
                      <th className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('status')}
                          className="inline-flex items-center gap-1 hover:text-[#141413]"
                        >
                          Status
                          <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th className="py-3 pl-3 pr-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#141413]/[0.06] text-xs">
                    {tableRows.map((p) => {
                      const inq = inquiriesByProperty[p.name.trim().toLowerCase()] || 0;
                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-[#FAF9F6] transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-8 rounded-lg overflow-hidden bg-[#ECEAE4] shrink-0">
                                <PropertyImage src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-[#141413] truncate max-w-[180px]">
                                  {p.name}
                                </div>
                                <div className="text-[11px] text-[#76746E] font-mono">{p.code}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[#52514D] whitespace-nowrap">{p.propertyType}</td>
                          <td className="py-3 px-3 text-[#52514D] max-w-[160px] truncate">
                            {extractCity(p.address)}
                          </td>
                          <td className="py-3 px-3 font-mono font-medium text-[#141413] tabular-nums whitespace-nowrap">
                            {formatCurrency(p.price, currency)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#52514D]">
                            {inq > 0 ? inq : '0'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusTag tone={STATUS_TONE[p.status]}>
                              {p.status.replace('_', ' ')}
                            </StatusTag>
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onNavigate('portfolio')}
                              className="text-xs font-medium text-[#141413] hover:text-[#8A6D46] inline-flex items-center gap-1"
                            >
                              <span>Edit</span>
                              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Responsive Property Cards */}
              <div className="md:hidden divide-y divide-[#141413]/[0.07]">
                {tableRows.map((p) => {
                  const inq = inquiriesByProperty[p.name.trim().toLowerCase()] || 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onNavigate('portfolio')}
                      className="w-full text-left p-4 flex items-center gap-3 hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="w-14 h-12 rounded-xl overflow-hidden bg-[#ECEAE4] shrink-0">
                        <PropertyImage src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413] truncate">{p.name}</span>
                          <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums shrink-0">
                            {formatCompactCurrency(p.price, currency)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#76746E] truncate">
                          {p.propertyType} · {extractCity(p.address)}
                        </div>
                        <div className="flex items-center justify-between pt-0.5">
                          <StatusTag tone={STATUS_TONE[p.status]}>
                            {p.status.replace('_', ' ')}
                          </StatusTag>
                          <span className="text-[11px] text-[#76746E] tabular-nums">
                            {inq} inquir{inq === 1 ? 'y' : 'ies'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Card>

        {/* Right: Real Geographic Portfolio Breakdown (honest — no fake map pins) */}
        <Card padding="md" className="xl:col-span-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413]">
                Portfolio Locations
              </h2>
              <p className="text-xs text-[#76746E] mt-0.5">
                Real markets derived from your saved listing addresses
              </p>
            </div>
            <MapPin className="w-4 h-4 text-[#8A6D46] shrink-0 mt-0.5" aria-hidden="true" />
          </div>

          {locationGroups.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#76746E]">
              Add properties with addresses to see geographic distribution.
            </div>
          ) : (
            <div className="space-y-2.5">
              {locationGroups.map((loc) => {
                const active = tableCity === loc.city;
                const pct = Math.max(8, Math.round((loc.count / Math.max(1, properties.length)) * 100));
                return (
                  <button
                    key={loc.city}
                    type="button"
                    onClick={() => setTableCity((prev) => (prev === loc.city ? 'All' : loc.city))}
                    className={`w-full text-left p-3 rounded-2xl border transition-all ${
                      active
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/[0.05] hover:bg-white hover:border-[#141413]/[0.15]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium truncate">{loc.city}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          active ? 'text-white/80' : 'text-[#52514D]'
                        }`}
                      >
                        {loc.count} {loc.count === 1 ? 'listing' : 'listings'}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-black/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${active ? 'bg-white' : 'bg-[#8A6D46]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div
                      className={`mt-1.5 text-[11px] tabular-nums ${
                        active ? 'text-white/75' : 'text-[#76746E]'
                      }`}
                    >
                      {formatCompactCurrency(loc.totalValue, currency)} portfolio value
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-[#76746E] leading-relaxed pt-1 border-t border-[#141413]/[0.06]">
            Select a city to filter the table. Interactive map pins will display automatically once latitude/longitude coordinates are stored on listings.
          </p>
        </Card>
      </section>

      {/* Section 5: Revenue & Growth Chart + Insights / Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <PortfolioGrowthChart
          properties={properties}
          currency={currency}
          onViewPortfolio={() => onNavigate('portfolio')}
        />

        <Card padding="lg" className="flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-[#141413]">
                Business Insights
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="text-xs font-medium text-[#8A6D46] hover:underline whitespace-nowrap"
              >
                Open AI
              </button>
            </div>
            <div className="divide-y divide-[#141413]/[0.06]">
              {insights.map((item) => (
                <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-xs font-semibold text-[#141413] leading-snug">{item.headline}</p>
                  <p className="text-xs text-[#76746E] leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
          <Button
            variant="secondary"
            size="md"
            trailingIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => onQuickPrompt('Show me my business summary')}
            className="w-full"
          >
            Ask AI for summary
          </Button>
        </Card>
      </section>

      {/* Recent Activities */}
      <Card padding="lg">
        <div className="flex items-center justify-between mb-4 gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141413]">Recent Activity</h2>
            <p className="text-xs text-[#76746E] mt-0.5">
              Property updates, buyer inquiries, appointments, and sales closings
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('consultations')}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#52514D] hover:text-[#141413]"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Appointments</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="text-xs font-medium text-[#8A6D46] hover:underline whitespace-nowrap shrink-0"
            >
              Open messages
            </button>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#76746E]">
            No activity recorded yet. Updates across Properties, Messages, and Sales appear here.
          </div>
        ) : (
          <div className="divide-y divide-[#141413]/[0.06]">
            {auditLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm text-[#141413] leading-snug">{log.summary}</p>
                  <p className="text-xs text-[#76746E]">
                    <span>{ACTOR_LABEL[log.actor]}</span>
                    <span className="mx-1.5 text-[#C7C4BC]" aria-hidden="true">
                      ·
                    </span>
                    <span>{log.entityName}</span>
                    <span className="mx-1.5 text-[#C7C4BC]" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums">{formatRelativeDate(log.createdAt)}</span>
                  </p>
                </div>
                {log.amount > 0 && (
                  <span className="font-mono text-xs font-medium text-[#141413] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                    {formatCurrency(log.amount, currency)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
