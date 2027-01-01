import type {
  WebsiteFontPairing,
  WebsiteNavLink,
  WebsiteSectionConfig,
  WebsiteTemplateId,
} from '../types/domain';

export interface WebsiteTemplateMeta {
  id: WebsiteTemplateId;
  name: string;
  tagline: string;
  bestFor: string;
  defaultBrandColor: string;
  defaultAccentColor: string;
  defaultFontPairing: WebsiteFontPairing;
  previewBg: string;
  previewHeader: string;
  previewCard: string;
}

export const WEBSITE_TEMPLATES: WebsiteTemplateMeta[] = [
  {
    id: 'luxury',
    name: 'Luxury Real Estate',
    tagline: 'Full-bleed editorial hero, dark header bar & refined gallery spacing.',
    bestFor: 'Prestige homes, villas & private estates',
    defaultBrandColor: '#111318',
    defaultAccentColor: '#9A7B4F',
    defaultFontPairing: 'editorial',
    previewBg: '#FAF8F4',
    previewHeader: '#111318',
    previewCard: '#FFFFFF',
  },
  {
    id: 'modern',
    name: 'Modern Property Agency',
    tagline: 'Crisp split hero, translucent nav bar & bold listing cards.',
    bestFor: 'Fast-growing multi-agent brokerages',
    defaultBrandColor: '#0F172A',
    defaultAccentColor: '#0F766E',
    defaultFontPairing: 'modern',
    previewBg: '#F6F7F9',
    previewHeader: '#FFFFFF',
    previewCard: '#FFFFFF',
  },
  {
    id: 'minimal',
    name: 'Minimal Property Showcase',
    tagline: 'Architectural whitespace, centered wordmark & photography-first grid.',
    bestFor: 'Boutique developers & design-led portfolios',
    defaultBrandColor: '#18181B',
    defaultAccentColor: '#3F3F46',
    defaultFontPairing: 'geometric',
    previewBg: '#FFFFFF',
    previewHeader: '#FFFFFF',
    previewCard: '#F9F9FA',
  },
  {
    id: 'corporate',
    name: 'Corporate Real Estate',
    tagline: 'Structured executive header, portfolio metrics band & sharp cards.',
    bestFor: 'Commercial advisories & investment firms',
    defaultBrandColor: '#0B1F3A',
    defaultAccentColor: '#1D4ED8',
    defaultFontPairing: 'classic',
    previewBg: '#F3F5F8',
    previewHeader: '#0B1F3A',
    previewCard: '#FFFFFF',
  },
  {
    id: 'agent',
    name: 'Independent Property Agent',
    tagline: 'Warm personal showcase with direct contact actions up front.',
    bestFor: 'Solo agents & neighborhood specialists',
    defaultBrandColor: '#1C1917',
    defaultAccentColor: '#047857',
    defaultFontPairing: 'editorial',
    previewBg: '#FBFBF9',
    previewHeader: '#FFFFFF',
    previewCard: '#FFFFFF',
  },
];

export const FONT_PAIRINGS: Array<{
  id: WebsiteFontPairing;
  label: string;
  headingClass: string;
  bodyClass: string;
  sample: string;
}> = [
  {
    id: 'editorial',
    label: 'Editorial Serif',
    headingClass: 'font-serif',
    bodyClass: 'font-sans',
    sample: 'Curated Residences',
  },
  {
    id: 'modern',
    label: 'Modern Sans',
    headingClass: 'font-display',
    bodyClass: 'font-sans',
    sample: 'Modern Living',
  },
  {
    id: 'geometric',
    label: 'Minimal Geometric',
    headingClass: 'font-sans tracking-tight',
    bodyClass: 'font-sans',
    sample: 'Architectural Spaces',
  },
  {
    id: 'classic',
    label: 'Classic Corporate',
    headingClass: 'font-serif tracking-tight',
    bodyClass: 'font-sans',
    sample: 'Executive Advisory',
  },
];

export const DEFAULT_SITE_SECTIONS: WebsiteSectionConfig[] = [
  { id: 'sec-hero', type: 'hero', label: 'Hero Banner', visible: true },
  { id: 'sec-featured', type: 'featured', label: 'Featured Properties', visible: true },
  { id: 'sec-listings', type: 'listings', label: 'Property Listings', visible: true },
  { id: 'sec-about', type: 'about', label: 'About Section', visible: true },
  { id: 'sec-contact', type: 'contact', label: 'Contact & Inquiry', visible: true },
  { id: 'sec-footer', type: 'footer', label: 'Footer', visible: true },
];

export const DEFAULT_NAV_LINKS: WebsiteNavLink[] = [
  { id: 'nav-featured', label: 'Featured', target: '#featured', visible: true },
  { id: 'nav-listings', label: 'Listings', target: '#listings', visible: true },
  { id: 'nav-about', label: 'About', target: '#about', visible: true },
  { id: 'nav-contact', label: 'Contact', target: '#contact', visible: true },
];

export function isSafeMediaUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) return true;
  return false;
}

export function isSafeSocialUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /^https?:\/\//i.test(trimmed);
}

export function getFontClasses(pairing?: WebsiteFontPairing): { heading: string; body: string } {
  const found = FONT_PAIRINGS.find((f) => f.id === pairing) ?? FONT_PAIRINGS[0];
  return { heading: found.headingClass, body: found.bodyClass };
}
