import React from 'react';
import {
  ArrowRight,
  Bath,
  BedDouble,
  Bot,
  Mail,
  MapPin,
  Maximize2,
  MessageCircle,
  Phone,
  Search,
  Star,
} from 'lucide-react';
import type {
  PublicPropertyListing,
  PublicSiteSnapshot,
  WebsiteSectionConfig,
} from '../types/domain';
import { formatCurrency } from '../lib/businessLogic';
import { SEED_IMAGES } from '../data/seedData';
import {
  DEFAULT_NAV_LINKS,
  DEFAULT_SITE_SECTIONS,
  getFontClasses,
  isSafeMediaUrl,
  isSafeSocialUrl,
} from '../lib/websiteTemplates';
import { PropertyImage } from './PropertyImage';

export interface PublicSiteFilterState {
  search: string;
  setSearch: (v: string) => void;
  typeFilter: string;
  setTypeFilter: (v: string) => void;
  statusFilter: 'All' | 'Available' | 'Reserved';
  setStatusFilter: (v: 'All' | 'Available' | 'Reserved') => void;
  minBedrooms: number;
  setMinBedrooms: (v: number) => void;
  maxPrice: number;
  setMaxPrice: (v: number) => void;
  sortBy: 'newest' | 'priceAsc' | 'priceDesc';
  setSortBy: (v: 'newest' | 'priceAsc' | 'priceDesc') => void;
  propertyTypes: string[];
}

interface PublicSiteRendererProps {
  site: PublicSiteSnapshot;
  filteredListings: PublicPropertyListing[];
  filters?: PublicSiteFilterState;
  previewMode?: 'desktop' | 'tablet' | 'mobile';
  compactPreview?: boolean;
  unreadRepliesCount?: number;
  hasVisitorThread?: boolean;
  onSelectListing?: (listing: PublicPropertyListing) => void;
  onOpenContact?: () => void;
  onOpenChat?: () => void;
  onOpenMessages?: () => void;
  onNavigateLanding?: () => void;
}

export const PublicSiteRenderer: React.FC<PublicSiteRendererProps> = ({
  site,
  filteredListings,
  filters,
  previewMode,
  compactPreview = false,
  unreadRepliesCount = 0,
  hasVisitorThread = false,
  onSelectListing,
  onOpenContact,
  onOpenChat,
  onOpenMessages,
  onNavigateLanding,
}) => {
  const template = site.templateId || 'luxury';
  const fonts = getFontClasses(site.fontPairing);
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(site.brandColor) ? site.brandColor : '#111318';
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(site.accentColor) ? site.accentColor : '#0F766E';
  const sections: WebsiteSectionConfig[] =
    site.sections && site.sections.length > 0 ? site.sections : DEFAULT_SITE_SECTIONS;
  const navLinks = (site.navLinks && site.navLinks.length > 0 ? site.navLinks : DEFAULT_NAV_LINKS).filter(
    (l) => l.visible
  );
  const heroCover =
    (isSafeMediaUrl(site.heroImageUrl) ? site.heroImageUrl : '') ||
    site.publicListings[0]?.imageUrl ||
    SEED_IMAGES.greenVilla;
  const safeLogo = isSafeMediaUrl(site.logoUrl) ? site.logoUrl : '';
  const availableCount = site.publicListings.filter((p) => p.status === 'Available').length;
  const featuredListings = site.publicListings.filter((p) => p.featured).length > 0
    ? site.publicListings.filter((p) => p.featured).slice(0, 3)
    : site.publicListings.slice(0, 3);
  const ctaText = site.heroCtaText || 'Browse Properties';

  const isNarrow = previewMode === 'mobile';
  const isTablet = previewMode === 'tablet';

  const surfaceBg =
    template === 'luxury'
      ? 'bg-[#FAF8F4]'
      : template === 'minimal'
        ? 'bg-white'
        : template === 'corporate'
          ? 'bg-[#F3F5F8]'
          : template === 'agent'
            ? 'bg-[#FBFBF9]'
            : 'bg-[#F6F7F9]';

  const cardRadius =
    template === 'corporate'
      ? 'rounded-lg'
      : template === 'minimal'
        ? 'rounded-none'
        : template === 'luxury'
          ? 'rounded-xl'
          : 'rounded-2xl';

  const gridCols = isNarrow
    ? 'grid-cols-1'
    : isTablet
      ? 'grid-cols-2'
      : compactPreview
        ? 'grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  const padX = compactPreview ? 'px-4' : 'px-4 lg:px-8';
  const container = compactPreview ? 'w-full' : 'max-w-6xl mx-auto';

  const socialEntries = Object.entries(site.socialLinks ?? {}).filter(([, val]) =>
    isSafeSocialUrl(val)
  );

  function renderPropertyCard(listing: PublicPropertyListing, emphasize = false) {
    return (
      <article
        key={listing.id}
        className={`bg-white border ${
          template === 'minimal' ? 'border-[#ECECEF]' : 'border-[#E4E7EB]'
        } ${cardRadius} overflow-hidden flex flex-col hover:shadow-md transition-all group`}
      >
        <button
          type="button"
          onClick={() => onSelectListing?.(listing)}
          className="text-left flex-1 flex flex-col cursor-pointer"
        >
          <div className={`relative ${emphasize ? 'aspect-[16/10]' : 'aspect-[4/3]'} w-full overflow-hidden bg-[#ECEEF2]`}>
            <PropertyImage
              src={listing.imageUrl || SEED_IMAGES.oakStreet}
              alt={listing.name}
              className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]"
            />
            {listing.featured && (
              <span
                className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium text-white backdrop-blur-md"
                style={{ backgroundColor: `${brandColor}CC` }}
              >
                <Star className="w-2.5 h-2.5 fill-current" />
                Featured
              </span>
            )}
            <span
              className={`absolute top-2.5 right-2.5 text-[10px] font-medium px-2 py-0.5 rounded-md backdrop-blur-md ${
                listing.status === 'Reserved'
                  ? 'bg-[#FEF3C7]/95 text-[#92400E]'
                  : 'bg-white/95 text-[#0F766E]'
              }`}
            >
              {listing.status}
            </span>
          </div>

          <div className={`${compactPreview ? 'p-3' : 'p-4 sm:p-5'} space-y-2 flex-1 flex flex-col justify-between w-full`}>
            <div className="space-y-1">
              <h3 className={`${fonts.heading} ${compactPreview ? 'text-xs' : 'text-base'} font-semibold text-[#111318] leading-snug truncate`}>
                {listing.name}
              </h3>
              <p className="text-[11px] text-[#6E7785] flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{listing.address}</span>
              </p>
            </div>

            <div className="pt-2.5 border-t border-[#F1F3F5] flex items-center justify-between gap-2">
              <span className={`${fonts.heading} ${compactPreview ? 'text-xs' : 'text-base'} font-semibold text-[#111318] tabular-nums`}>
                {formatCurrency(listing.price, site.currency)}
              </span>
              <div className="flex items-center gap-2 text-[11px] text-[#6E7785]">
                {typeof listing.bedrooms === 'number' && listing.bedrooms > 0 && (
                  <span className="inline-flex items-center gap-0.5">
                    <BedDouble className="w-3 h-3" aria-hidden="true" />
                    {listing.bedrooms}
                  </span>
                )}
                {typeof listing.bathrooms === 'number' && listing.bathrooms > 0 && (
                  <span className="inline-flex items-center gap-0.5">
                    <Bath className="w-3 h-3" aria-hidden="true" />
                    {listing.bathrooms}
                  </span>
                )}
                {!compactPreview && listing.floorArea && (
                  <span className="hidden sm:inline-flex items-center gap-0.5">
                    <Maximize2 className="w-3 h-3" aria-hidden="true" />
                    {listing.floorArea}
                  </span>
                )}
              </div>
            </div>
          </div>
        </button>
      </article>
    );
  }

  function renderHeader() {
    const isDarkHeader = template === 'luxury' || template === 'corporate';
    return (
      <header
        className={`${compactPreview ? '' : 'sticky top-0 z-30'} border-b ${
          isDarkHeader ? 'border-white/10 text-white' : 'bg-white/95 backdrop-blur-md border-[#E4E7EB] text-[#111318]'
        }`}
        style={isDarkHeader ? { backgroundColor: brandColor } : undefined}
      >
        <div
          className={`${container} ${padX} ${compactPreview ? 'h-12' : 'h-16'} flex items-center justify-between gap-3`}
        >
          <a href="#top" className="flex items-center gap-2 min-w-0">
            {safeLogo ? (
              <img
                src={safeLogo}
                alt={site.businessName}
                className={`${compactPreview ? 'w-6 h-6' : 'w-8 h-8'} rounded-md object-contain bg-white p-0.5 border border-black/10 shrink-0`}
              />
            ) : (
              <span
                className={`${compactPreview ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-sm'} rounded-md flex items-center justify-center font-bold shrink-0 ${
                  isDarkHeader ? 'bg-white/15 text-white' : 'text-white'
                }`}
                style={!isDarkHeader ? { backgroundColor: brandColor } : undefined}
              >
                {(site.businessName || 'E').slice(0, 1).toUpperCase()}
              </span>
            )}
            <span
              className={`${fonts.heading} ${compactPreview ? 'text-xs' : 'text-sm sm:text-base'} font-semibold tracking-tight truncate`}
            >
              {site.businessName}
            </span>
          </a>

          {!isNarrow && !compactPreview && (
            <nav className={`hidden md:flex items-center gap-6 text-xs font-medium ${isDarkHeader ? 'text-white/80' : 'text-[#4E5663]'}`}>
              {navLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.target}
                  className={isDarkHeader ? 'hover:text-white transition-colors' : 'hover:text-[#111318] transition-colors'}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {!compactPreview && (hasVisitorThread || unreadRepliesCount > 0) && onOpenMessages && (
              <button
                type="button"
                onClick={onOpenMessages}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  isDarkHeader
                    ? 'border-white/25 text-white hover:bg-white/10'
                    : 'border-[#D5DAE2] bg-white text-[#111318] hover:bg-[#F8F9FA]'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Messages</span>
                {unreadRepliesCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#0F766E] text-white text-[10px] font-mono leading-none">
                    {unreadRepliesCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenChat}
              className={`inline-flex items-center gap-1.5 ${
                compactPreview ? 'px-2.5 py-1 text-[10px]' : 'px-3.5 py-2 text-xs'
              } font-medium text-white rounded-lg hover:opacity-95 transition-opacity cursor-pointer`}
              style={{ backgroundColor: accentColor }}
            >
              <Bot className={compactPreview ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
              <span>{compactPreview ? 'Ask AI' : 'Ask AI Assistant'}</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  function renderHero() {
    if (template === 'luxury') {
      return (
        <section id="top" className="relative overflow-hidden bg-[#111318] text-white">
          <div className="absolute inset-0">
            <PropertyImage src={heroCover} alt={site.headline || site.businessName} priority className="w-full h-full opacity-55" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111318]/90 via-[#111318]/45 to-[#111318]/30" />
          </div>
          <div className={`relative ${container} ${padX} ${compactPreview ? 'py-10' : 'py-20 lg:py-28'} max-w-3xl`}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80 mb-3">
              {availableCount} Private Listings Available
            </p>
            <h1 className={`${fonts.heading} ${compactPreview ? 'text-xl' : 'text-3xl sm:text-5xl lg:text-[54px]'} font-semibold tracking-tight leading-[1.06]`}>
              {site.headline || site.businessName}
            </h1>
            <p className={`${compactPreview ? 'text-xs mt-2 line-clamp-2' : 'text-base sm:text-lg mt-4 max-w-2xl'} text-white/80 leading-relaxed`}>
              {site.tagline}
            </p>
            <div className={`flex flex-wrap items-center gap-3 ${compactPreview ? 'mt-4' : 'mt-7'}`}>
              <a
                href="#listings"
                className={`inline-flex items-center gap-2 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-6 py-3 text-xs'} font-medium text-white rounded-md`}
                style={{ backgroundColor: accentColor }}
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              {!compactPreview && (
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="px-6 py-3 text-xs font-medium border border-white/35 text-white rounded-md hover:bg-white/10 cursor-pointer"
                >
                  Private Inquiry
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    if (template === 'minimal') {
      return (
        <section id="top" className="bg-white border-b border-[#ECECEF]">
          <div className={`${container} ${padX} ${compactPreview ? 'py-8' : 'py-16 lg:py-20'} text-center space-y-4`}>
            <h1 className={`${fonts.heading} ${compactPreview ? 'text-xl' : 'text-3xl sm:text-5xl'} font-medium tracking-tight text-[#111318] max-w-3xl mx-auto leading-[1.1]`}>
              {site.headline || site.businessName}
            </h1>
            <p className={`${compactPreview ? 'text-xs line-clamp-2' : 'text-sm sm:text-base'} text-[#6E7785] max-w-xl mx-auto`}>
              {site.tagline}
            </p>
            <div className="pt-1">
              <a
                href="#listings"
                className={`inline-flex items-center gap-2 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium text-white`}
                style={{ backgroundColor: brandColor }}
              >
                {ctaText}
              </a>
            </div>
            <div className={`${compactPreview ? 'mt-5 aspect-[16/8]' : 'mt-10 aspect-[21/9]'} overflow-hidden bg-[#F1F2F4]`}>
              <PropertyImage src={heroCover} alt={site.headline || site.businessName} priority className="w-full h-full" />
            </div>
          </div>
        </section>
      );
    }

    if (template === 'corporate') {
      return (
        <section id="top" className="text-white" style={{ backgroundColor: brandColor }}>
          <div className={`${container} ${padX} ${compactPreview ? 'py-8' : 'py-14 lg:py-18'} grid grid-cols-1 ${isNarrow ? '' : 'md:grid-cols-12'} gap-6 items-center`}>
            <div className={`${isNarrow ? '' : 'md:col-span-7'} space-y-4`}>
              <h1 className={`${fonts.heading} ${compactPreview ? 'text-lg' : 'text-3xl sm:text-4xl'} font-semibold leading-tight`}>
                {site.headline || site.businessName}
              </h1>
              <p className={`${compactPreview ? 'text-[11px] line-clamp-2' : 'text-sm sm:text-base'} text-white/75 max-w-xl`}>
                {site.tagline}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <a
                  href="#listings"
                  className={`inline-flex items-center gap-1.5 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium text-white rounded-md`}
                  style={{ backgroundColor: accentColor }}
                >
                  {ctaText}
                </a>
                {!compactPreview && (
                  <button
                    type="button"
                    onClick={onOpenContact}
                    className="px-5 py-2.5 text-xs font-medium border border-white/25 rounded-md text-white hover:bg-white/10 cursor-pointer"
                  >
                    Speak with Advisory
                  </button>
                )}
              </div>
            </div>
            <div className={`${isNarrow ? '' : 'md:col-span-5'}`}>
              <div className="aspect-[16/10] rounded-lg overflow-hidden border border-white/15 bg-black/20">
                <PropertyImage src={heroCover} alt={site.headline || site.businessName} priority className="w-full h-full" />
              </div>
            </div>
          </div>
          <div className="border-t border-white/10 bg-black/15">
            <div className={`${container} ${padX} py-3 flex flex-wrap items-center gap-6 text-[11px] text-white/80`}>
              <span><strong className="text-white font-mono">{site.publicListings.length}</strong> Active Listings</span>
              <span><strong className="text-white font-mono">{availableCount}</strong> Immediately Available</span>
              <span><strong className="text-white">Verified</strong> Direct Representation</span>
            </div>
          </div>
        </section>
      );
    }

    if (template === 'agent') {
      return (
        <section id="top" className="bg-white border-b border-[#E8E6E1]">
          <div className={`${container} ${padX} ${compactPreview ? 'py-7' : 'py-14 lg:py-18'} grid grid-cols-1 ${isNarrow ? '' : 'md:grid-cols-12'} gap-6 items-center`}>
            <div className={`${isNarrow ? '' : 'md:col-span-6'} space-y-4`}>
              <div className="inline-flex items-center gap-2.5">
                {safeLogo ? (
                  <img src={safeLogo} alt="" className="w-10 h-10 rounded-full object-cover border border-[#E4E7EB]" />
                ) : (
                  <span
                    className="w-10 h-10 rounded-full text-white flex items-center justify-center text-sm font-bold"
                    style={{ backgroundColor: accentColor }}
                  >
                    {(site.businessName || 'A').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div>
                  <p className="text-xs font-semibold text-[#111318]">{site.businessName}</p>
                  <p className="text-[11px] text-[#6E7785]">Independent Property Advisor</p>
                </div>
              </div>
              <h1 className={`${fonts.heading} ${compactPreview ? 'text-lg' : 'text-3xl sm:text-4xl'} font-semibold text-[#111318] leading-tight`}>
                {site.headline || site.businessName}
              </h1>
              <p className={`${compactPreview ? 'text-[11px] line-clamp-2' : 'text-sm sm:text-base'} text-[#4E5663]`}>
                {site.tagline}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onOpenContact}
                  className={`inline-flex items-center gap-1.5 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium text-white rounded-full cursor-pointer`}
                  style={{ backgroundColor: accentColor }}
                >
                  Book Consultation
                </button>
                <a
                  href="#listings"
                  className={`inline-flex items-center gap-1.5 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium border border-[#D5DAE2] text-[#111318] rounded-full`}
                >
                  {ctaText}
                </a>
              </div>
            </div>
            <div className={`${isNarrow ? '' : 'md:col-span-6'}`}>
              <div className="aspect-[16/10] rounded-3xl overflow-hidden border border-[#E8E6E1] shadow-sm">
                <PropertyImage src={heroCover} alt={site.headline || site.businessName} priority className="w-full h-full" />
              </div>
            </div>
          </div>
        </section>
      );
    }

    // Default: 'modern'
    return (
      <section id="top" className="border-b border-[#E4E7EB] bg-white">
        <div className={`${container} ${padX} ${compactPreview ? 'py-7' : 'py-12 lg:py-16'} grid grid-cols-1 ${isNarrow ? '' : 'md:grid-cols-12'} gap-8 items-center`}>
          <div className={`${isNarrow ? '' : 'md:col-span-6'} space-y-4`}>
            <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: accentColor }}>
              {availableCount} Available Residences
            </p>
            <h1 className={`${fonts.heading} ${compactPreview ? 'text-lg' : 'text-3xl sm:text-4xl lg:text-[42px]'} font-semibold tracking-tight text-[#111318] leading-[1.08]`}>
              {site.headline || site.businessName}
            </h1>
            <p className={`${compactPreview ? 'text-[11px] line-clamp-2' : 'text-base'} text-[#4E5663] leading-relaxed`}>
              {site.tagline}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="#listings"
                className={`inline-flex items-center gap-2 ${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-3 text-xs'} font-medium text-white rounded-xl hover:opacity-95 transition-opacity`}
                style={{ backgroundColor: brandColor }}
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              {!compactPreview && (
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="inline-flex items-center gap-2 px-5 py-3 text-xs font-medium border border-[#D5DAE2] bg-white text-[#111318] rounded-xl hover:bg-[#F8F9FA] cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" style={{ color: accentColor }} aria-hidden="true" />
                  <span>Ask AI Sales Assistant</span>
                </button>
              )}
            </div>
          </div>
          <div className={`${isNarrow ? '' : 'md:col-span-6'}`}>
            <div className="aspect-[16/10] rounded-2xl overflow-hidden border border-[#E4E7EB] shadow-md bg-[#ECEEF2]">
              <PropertyImage src={heroCover} alt={site.headline || site.businessName} priority className="w-full h-full" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  function renderFeatured() {
    if (featuredListings.length === 0) return null;
    return (
      <section id="featured" className={`${container} ${padX} ${compactPreview ? 'py-6' : 'py-12'} space-y-5 w-full`}>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: accentColor }}>
              Highlighted
            </p>
            <h2 className={`${fonts.heading} ${compactPreview ? 'text-sm' : 'text-2xl'} font-semibold text-[#111318]`}>
              {site.featuredHeading || 'Signature Residences'}
            </h2>
          </div>
          <a href="#listings" className="text-xs font-medium hover:underline" style={{ color: accentColor }}>
            View all
          </a>
        </div>
        <div className={`grid gap-4 ${compactPreview ? (isNarrow ? 'grid-cols-1' : 'grid-cols-2') : isNarrow ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'}`}>
          {(compactPreview ? featuredListings.slice(0, 2) : featuredListings).map((p) =>
            renderPropertyCard(p, true)
          )}
        </div>
      </section>
    );
  }

  function renderListings() {
    const items = compactPreview ? filteredListings.slice(0, 2) : filteredListings;
    return (
      <section id="listings" className={`${container} ${padX} ${compactPreview ? 'py-6' : 'py-12'} space-y-5 w-full`}>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className={`${fonts.heading} ${compactPreview ? 'text-sm' : 'text-2xl'} font-semibold text-[#111318]`}>
              Available Properties
            </h2>
            {!compactPreview && (
              <p className="text-xs text-[#6E7785] mt-0.5">
                Explore photos, floor plans, and request a private viewing directly.
              </p>
            )}
          </div>
          <span className="text-[11px] text-[#6E7785] tabular-nums">
            {compactPreview && filteredListings.length > items.length
              ? `Previewing ${items.length} of ${filteredListings.length}`
              : `${filteredListings.length} listing${filteredListings.length === 1 ? '' : 's'}`}
          </span>
        </div>

        {!compactPreview && filters && (
          <div className={`bg-white border border-[#E4E7EB] ${cardRadius} p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5`}>
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search listings"
                value={filters.search}
                onChange={(e) => filters.setSearch(e.target.value)}
                placeholder="Search location, title, or features..."
                className="w-full h-10 pl-9 pr-3 text-xs border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>
            <select
              aria-label="Filter by property type"
              value={filters.typeFilter}
              onChange={(e) => filters.setTypeFilter(e.target.value)}
              className="h-10 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
            >
              <option value="All">All types</option>
              {filters.propertyTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="Filter by availability"
              value={filters.statusFilter}
              onChange={(e) => filters.setStatusFilter(e.target.value as 'All' | 'Available' | 'Reserved')}
              className="h-10 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
            >
              <option value="All">All active</option>
              <option value="Available">Available</option>
              <option value="Reserved">Reserved</option>
            </select>
            <select
              aria-label="Minimum bedrooms"
              value={filters.minBedrooms}
              onChange={(e) => filters.setMinBedrooms(Number(e.target.value))}
              className="h-10 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
            >
              <option value={0}>Any bedrooms</option>
              <option value={1}>1+ BR</option>
              <option value={2}>2+ BR</option>
              <option value={3}>3+ BR</option>
              <option value={4}>4+ BR</option>
            </select>
            <select
              aria-label="Maximum budget"
              value={filters.maxPrice}
              onChange={(e) => filters.setMaxPrice(Number(e.target.value))}
              className="h-10 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
            >
              <option value={0}>Any budget</option>
              <option value={500000}>Up to {formatCurrency(500000, site.currency)}</option>
              <option value={1000000}>Up to {formatCurrency(1000000, site.currency)}</option>
              <option value={2000000}>Up to {formatCurrency(2000000, site.currency)}</option>
              <option value={30000000}>Up to {formatCurrency(30000000, site.currency)}</option>
            </select>
          </div>
        )}

        {items.length === 0 ? (
          <div className={`bg-white border border-[#E4E7EB] ${cardRadius} p-10 text-center space-y-2`}>
            <p className="text-sm font-semibold text-[#111318]">No matching properties found</p>
            <p className="text-xs text-[#6E7785]">
              Adjust your search filters or contact our team for off-market recommendations.
            </p>
          </div>
        ) : (
          <div className={`grid gap-5 ${gridCols}`}>
            {items.map((listing) => renderPropertyCard(listing))}
          </div>
        )}
      </section>
    );
  }

  function renderAbout() {
    return (
      <section id="about" className="border-t border-[#E4E7EB] bg-white">
        <div className={`${container} ${padX} ${compactPreview ? 'py-6' : 'py-14'} space-y-3`}>
          <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: accentColor }}>
            About {site.businessName}
          </p>
          <h2 className={`${fonts.heading} ${compactPreview ? 'text-sm' : 'text-2xl'} font-semibold text-[#111318]`}>
            Dedicated Real Estate Representation
          </h2>
          <p className={`${compactPreview ? 'text-[11px] line-clamp-3' : 'text-sm'} text-[#4E5663] leading-relaxed max-w-3xl whitespace-pre-line`}>
            {site.aboutText}
          </p>
        </div>
      </section>
    );
  }

  function renderContact() {
    return (
      <section id="contact" className="border-t border-[#E4E7EB] bg-white/60">
        <div className={`${container} ${padX} ${compactPreview ? 'py-6' : 'py-14'} grid grid-cols-1 ${isNarrow || compactPreview ? '' : 'md:grid-cols-12'} gap-6 items-center`}>
          <div className={`${isNarrow || compactPreview ? '' : 'md:col-span-7'} space-y-2`}>
            <h2 className={`${fonts.heading} ${compactPreview ? 'text-sm' : 'text-2xl'} font-semibold text-[#111318]`}>
              Contact &amp; Private Viewings
            </h2>
            <div className="space-y-2 text-xs text-[#4E5663] pt-1">
              {site.contactEmail && (
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#6E7785] shrink-0" aria-hidden="true" />
                  <span>{site.contactEmail}</span>
                </div>
              )}
              {site.contactPhone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-[#6E7785] shrink-0" aria-hidden="true" />
                  <span className="font-mono">{site.contactPhone}</span>
                </div>
              )}
              {site.officeAddress && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#6E7785] shrink-0" aria-hidden="true" />
                  <span>{site.officeAddress}</span>
                </div>
              )}
            </div>
          </div>
          <div className={`${isNarrow || compactPreview ? '' : 'md:col-span-5'} flex flex-wrap gap-2.5 md:justify-end`}>
            <button
              type="button"
              onClick={onOpenContact}
              className={`${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium text-white rounded-xl cursor-pointer`}
              style={{ backgroundColor: brandColor }}
            >
              Send Inquiry
            </button>
            <button
              type="button"
              onClick={onOpenChat}
              className={`${compactPreview ? 'px-3 py-1.5 text-[11px]' : 'px-5 py-2.5 text-xs'} font-medium border border-[#D1D5DB] bg-white text-[#111318] rounded-xl cursor-pointer`}
            >
              Chat with AI
            </button>
          </div>
        </div>
      </section>
    );
  }

  function renderFooter() {
    return (
      <footer className="mt-auto border-t border-[#E4E7EB] bg-white">
        <div className={`${container} ${padX} ${compactPreview ? 'py-4 text-[10px]' : 'py-7 text-xs'} flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[#6E7785]`}>
          <div className="space-y-1">
            <p className="font-medium text-[#111318]">
              © {new Date().getFullYear()} {site.businessName}
            </p>
            {site.footerText && <p className="max-w-md">{site.footerText}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {socialEntries.map(([platform, url]) => (
              <a
                key={platform}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="capitalize hover:text-[#111318] transition-colors"
              >
                {platform}
              </a>
            ))}
            {!compactPreview &&
              (onNavigateLanding ? (
                <button
                  type="button"
                  onClick={onNavigateLanding}
                  className="hover:text-[#111318] transition-colors cursor-pointer"
                >
                  Powered by ESTSETUP
                </button>
              ) : (
                <a href="/landing" className="hover:text-[#111318] transition-colors">
                  Powered by ESTSETUP
                </a>
              ))}
          </div>
        </div>
      </footer>
    );
  }

  return (
    <div className={`${compactPreview ? 'min-h-[360px]' : 'min-h-screen'} ${surfaceBg} ${fonts.body} text-[#111318] flex flex-col`}>
      {renderHeader()}
      {sections
        .filter((s) => s.visible)
        .map((section) => {
          switch (section.type) {
            case 'hero':
              return <React.Fragment key={section.id}>{renderHero()}</React.Fragment>;
            case 'featured':
              return <React.Fragment key={section.id}>{renderFeatured()}</React.Fragment>;
            case 'listings':
              return <React.Fragment key={section.id}>{renderListings()}</React.Fragment>;
            case 'about':
              return <React.Fragment key={section.id}>{renderAbout()}</React.Fragment>;
            case 'contact':
              return <React.Fragment key={section.id}>{renderContact()}</React.Fragment>;
            case 'footer':
              return <React.Fragment key={section.id}>{renderFooter()}</React.Fragment>;
            default:
              return null;
          }
        })}
    </div>
  );
};
