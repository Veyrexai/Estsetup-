import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Monitor,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppRoute,
  Organization,
  Property,
  PropertyWebsiteConfig,
  PublicPropertyListing,
  PublicSiteSnapshot,
  WebsiteBotConfig,
  WebsiteFontPairing,
  WebsiteNavLink,
  WebsiteSectionConfig,
  WebsiteTemplateId,
} from '../types/domain';
import {
  DEFAULT_NAV_LINKS,
  DEFAULT_SITE_SECTIONS,
  FONT_PAIRINGS,
  WEBSITE_TEMPLATES,
} from '../lib/websiteTemplates';
import { PublicSiteRenderer } from './PublicSiteRenderer';
import {
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  StatusTag,
  Textarea,
} from './ui';

interface PropertyWebsiteViewProps {
  organization: Organization;
  properties: Property[];
  bots: WebsiteBotConfig[];
  onSaveWebsite: (website: PropertyWebsiteConfig) => Promise<void>;
  onOpenLiveSite: (slug: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type BuilderTab = 'templates' | 'sections' | 'content' | 'contact' | 'seo';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

async function resizeImageToDataUrl(
  file: File,
  maxSide: number,
  maxBytesLength: number
): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Image must be JPG, PNG, or WebP.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable for image compression.');
  ctx.drawImage(img, 0, 0, w, h);

  let encoded = canvas.toDataURL('image/webp', 0.82);
  if (!encoded.startsWith('data:image/webp')) {
    encoded = canvas.toDataURL('image/jpeg', 0.8);
  }
  if (encoded.length > maxBytesLength) {
    encoded = canvas.toDataURL('image/jpeg', 0.65);
  }
  if (encoded.length > maxBytesLength) {
    throw new Error('Image is still too large after optimization. Please choose a smaller file.');
  }
  return encoded;
}

export const PropertyWebsiteView: React.FC<PropertyWebsiteViewProps> = ({
  organization,
  properties,
  bots,
  onSaveWebsite,
  onOpenLiveSite,
  onNavigate,
}) => {
  const initialConfig: PropertyWebsiteConfig = useMemo(() => {
    const fallbackSlug = sanitizeSlugInput(organization.businessName) || 'mercer-real-estate';
    const base = organization.propertyWebsite;

    // Load draft overlay if user previously saved an unpublished draft
    let draftParsed: Partial<PropertyWebsiteConfig> | null = null;
    if (base?.hasUnpublishedDraft && base?.draftConfigJson) {
      try {
        draftParsed = JSON.parse(base.draftConfigJson) as Partial<PropertyWebsiteConfig>;
      } catch {
        draftParsed = null;
      }
    }
    const merged = draftParsed ? { ...base, ...draftParsed } : base;

    return {
      published: base?.published ?? true,
      slug: sanitizeSlugInput(merged?.slug || fallbackSlug) || 'mercer-real-estate',
      customDomain: merged?.customDomain ?? '',
      businessDisplayName: merged?.businessDisplayName || organization.businessName,
      headline: merged?.headline || 'Curated Homes & Private Residences',
      tagline:
        merged?.tagline ||
        'Curated residences, modern estates, and commercial opportunities backed by dedicated advisors.',
      aboutText:
        merged?.aboutText ||
        `${organization.businessName} delivers transparent property advisory, verified private viewings, and real-time market guidance.`,
      brandColor:
        merged?.brandColor && HEX_COLOR_RE.test(merged.brandColor) ? merged.brandColor : '#111318',
      accentColor:
        merged?.accentColor && HEX_COLOR_RE.test(merged.accentColor) ? merged.accentColor : '#0F766E',
      logoUrl: merged?.logoUrl ?? '',
      faviconUrl: merged?.faviconUrl ?? '',
      heroImageUrl: merged?.heroImageUrl ?? '',
      heroCtaText: merged?.heroCtaText || 'Browse Properties',
      featuredHeading: merged?.featuredHeading || 'Signature Residences',
      footerText:
        merged?.footerText || 'Independent real estate representation & private property advisory.',
      templateId: merged?.templateId || 'luxury',
      fontPairing: merged?.fontPairing || 'editorial',
      navLinks:
        Array.isArray(merged?.navLinks) && merged!.navLinks.length > 0
          ? merged!.navLinks
          : DEFAULT_NAV_LINKS.map((l) => ({ ...l })),
      sections:
        Array.isArray(merged?.sections) && merged!.sections.length > 0
          ? merged!.sections
          : DEFAULT_SITE_SECTIONS.map((s) => ({ ...s })),
      socialLinks: {
        instagram: merged?.socialLinks?.instagram ?? '',
        facebook: merged?.socialLinks?.facebook ?? '',
        linkedin: merged?.socialLinks?.linkedin ?? '',
        youtube: merged?.socialLinks?.youtube ?? '',
        twitter: merged?.socialLinks?.twitter ?? '',
        whatsapp: merged?.socialLinks?.whatsapp ?? '',
      },
      contactEmail: merged?.contactEmail || organization.contactEmail || '',
      contactPhone: merged?.contactPhone || organization.contactPhone || '',
      officeAddress: merged?.officeAddress ?? '',
      seoTitle: merged?.seoTitle || `${organization.businessName} | Featured Properties`,
      seoDescription:
        merged?.seoDescription ||
        `Browse available properties, filter by budget and bedrooms, and schedule a private viewing with ${organization.businessName}.`,
      featuredWidgetId: merged?.featuredWidgetId || bots[0]?.widgetId || '',
      hasUnpublishedDraft: Boolean(base?.hasUnpublishedDraft),
      updatedAt: base?.updatedAt || new Date().toISOString(),
    };
  }, [organization, bots]);

  const [form, setForm] = useState<PropertyWebsiteConfig>(initialConfig);
  const [activeTab, setActiveTab] = useState<BuilderTab>('templates');
  const [savingMode, setSavingMode] = useState<'draft' | 'publish' | null>(null);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);
  const heroInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(initialConfig);
  }, [initialConfig]);

  const activeListings: PublicPropertyListing[] = useMemo(
    () =>
      properties
        .filter((p) => p.published !== false && (p.status === 'Available' || p.status === 'Reserved'))
        .map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          address: p.address,
          propertyType: p.propertyType,
          price: p.price,
          status: p.status,
          bedrooms: p.bedrooms,
          bathrooms: p.bathrooms,
          landSize: p.landSize,
          floorArea: p.floorArea,
          amenities: p.amenities,
          features: p.features,
          featured: Boolean(p.featured),
          published: true,
          description: p.description,
          imageUrl: p.imageUrl,
        })),
    [properties]
  );

  const safeSlug = sanitizeSlugInput(form.slug) || 'my-agency';
  const localPreviewPath = `/site/${safeSlug}`;
  const fullPreviewUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${localPreviewPath}`
      : `https://${safeSlug}.estsetup.com`;

  const previewSnapshot: PublicSiteSnapshot = useMemo(
    () => ({
      slug: safeSlug,
      businessName: form.businessDisplayName || organization.businessName,
      headline: form.headline,
      tagline: form.tagline,
      aboutText: form.aboutText,
      logoUrl: form.logoUrl,
      brandColor: form.brandColor,
      accentColor: form.accentColor,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      officeAddress: form.officeAddress,
      customDomain: form.customDomain,
      seoTitle: form.seoTitle,
      seoDescription: form.seoDescription,
      published: form.published,
      featuredWidgetId: form.featuredWidgetId,
      currency: organization.currency,
      templateId: form.templateId || 'luxury',
      fontPairing: form.fontPairing || 'editorial',
      faviconUrl: form.faviconUrl || '',
      heroImageUrl: form.heroImageUrl || '',
      heroCtaText: form.heroCtaText || 'Browse Properties',
      featuredHeading: form.featuredHeading || 'Signature Residences',
      footerText: form.footerText || '',
      navLinks: form.navLinks,
      sections: form.sections,
      socialLinks: form.socialLinks,
      publicListings: activeListings,
      updatedAt: form.updatedAt,
    }),
    [form, safeSlug, organization.businessName, organization.currency, activeListings]
  );

  function applyTemplate(templateId: WebsiteTemplateId) {
    const meta = WEBSITE_TEMPLATES.find((t) => t.id === templateId);
    if (!meta) return;
    setForm((prev) => ({
      ...prev,
      templateId,
      brandColor: meta.defaultBrandColor,
      accentColor: meta.defaultAccentColor,
      fontPairing: meta.defaultFontPairing,
    }));
    setStatusNotice(`Applied "${meta.name}" template. Click Publish Changes when ready.`);
  }

  function moveSection(index: number, delta: -1 | 1) {
    const list = [...(form.sections || DEFAULT_SITE_SECTIONS)];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(target, 0, moved);
    setForm({ ...form, sections: list });
  }

  function toggleSection(index: number) {
    const list = [...(form.sections || DEFAULT_SITE_SECTIONS)];
    list[index] = { ...list[index], visible: !list[index].visible };
    setForm({ ...form, sections: list });
  }

  function updateNavLink(index: number, patch: Partial<WebsiteNavLink>) {
    const list = [...(form.navLinks || DEFAULT_NAV_LINKS)];
    list[index] = { ...list[index], ...patch };
    setForm({ ...form, navLinks: list });
  }

  async function handleUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoUrl' | 'faviconUrl' | 'heroImageUrl',
    maxSide: number,
    maxLen: number
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await resizeImageToDataUrl(file, maxSide, maxLen);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to optimize image.');
    }
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(fullPreviewUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  function validateForm(): string | null {
    const cleanedSlug = sanitizeSlugInput(form.slug);
    if (cleanedSlug.length < 3) {
      return 'Website slug must be at least 3 lowercase letters, numbers, or hyphens.';
    }
    if (!form.headline.trim()) {
      return 'Hero heading is required.';
    }
    if (!HEX_COLOR_RE.test(form.brandColor) || !HEX_COLOR_RE.test(form.accentColor)) {
      return 'Brand and accent colors must be valid 6-digit hex codes (e.g. #111318).';
    }
    return null;
  }

  async function persistChanges(mode: 'draft' | 'publish') {
    const err = validateForm();
    if (err) {
      setError(err);
      return;
    }
    setSavingMode(mode);
    setError('');
    setStatusNotice('');
    try {
      const cleanedSlug = sanitizeSlugInput(form.slug);
      const nextValues: PropertyWebsiteConfig = {
        ...form,
        slug: cleanedSlug,
        customDomain: form.customDomain.trim().toLowerCase(),
        businessDisplayName: (form.businessDisplayName || organization.businessName).trim().slice(0, 120),
        headline: form.headline.trim().slice(0, 160),
        tagline: form.tagline.trim().slice(0, 240),
        aboutText: form.aboutText.trim().slice(0, 2000),
        heroCtaText: (form.heroCtaText || 'Browse Properties').trim().slice(0, 60),
        featuredHeading: (form.featuredHeading || 'Signature Residences').trim().slice(0, 100),
        footerText: (form.footerText || '').trim().slice(0, 240),
        contactEmail: form.contactEmail.trim().slice(0, 160),
        contactPhone: form.contactPhone.trim().slice(0, 40),
        officeAddress: form.officeAddress.trim().slice(0, 240),
        seoTitle: form.seoTitle.trim().slice(0, 120),
        seoDescription: form.seoDescription.trim().slice(0, 320),
        featuredWidgetId: form.featuredWidgetId || bots[0]?.widgetId || '',
        updatedAt: new Date().toISOString(),
      };

      if (mode === 'draft') {
        const draftPayload = { ...nextValues };
        delete draftPayload.draftConfigJson;
        await onSaveWebsite({
          ...(organization.propertyWebsite ?? nextValues),
          hasUnpublishedDraft: true,
          draftConfigJson: JSON.stringify(draftPayload).slice(0, 440_000),
          updatedAt: new Date().toISOString(),
        });
        setForm((prev) => ({ ...prev, hasUnpublishedDraft: true }));
        setStatusNotice('Draft saved. Your live published website has not changed yet.');
      } else {
        await onSaveWebsite({
          ...nextValues,
          published: true,
          hasUnpublishedDraft: false,
          draftConfigJson: '',
        });
        setForm((prev) => ({ ...prev, published: true, hasUnpublishedDraft: false }));
        setStatusNotice('Website published live! Visitors now see your latest design and listings.');
      }
    } catch (saveErr) {
      setError(saveErr instanceof Error ? saveErr.message : 'Unable to save website settings.');
    } finally {
      setSavingMode(null);
    }
  }

  const tabs: Array<{ id: BuilderTab; label: string }> = [
    { id: 'templates', label: 'Brand' },
    { id: 'sections', label: 'Sections' },
    { id: 'content', label: 'Content' },
    { id: 'contact', label: 'Contact' },
    { id: 'seo', label: 'SEO' },
  ];

  const sectionList: WebsiteSectionConfig[] =
    form.sections && form.sections.length > 0 ? form.sections : DEFAULT_SITE_SECTIONS;
  const navList: WebsiteNavLink[] =
    form.navLinks && form.navLinks.length > 0 ? form.navLinks : DEFAULT_NAV_LINKS;

  return (
    <div className="space-y-5 animate-panel-in">
      <PageHeader
        eyebrow="Website Builder"
        title="Real Estate Website Builder"
        description={`Choose a template, customize sections, preview across devices, and publish ${activeListings.length} active public listings.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {form.hasUnpublishedDraft && <StatusTag tone="warning">Unpublished draft</StatusTag>}
            <StatusTag tone={form.published ? 'success' : 'neutral'}>
              {form.published ? 'Published' : 'Private'}
            </StatusTag>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={
                copiedUrl ? (
                  <Check className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )
              }
              onClick={handleCopyUrl}
            >
              {copiedUrl ? 'Copied' : 'Copy link'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={savingMode !== null}
              leadingIcon={<Save className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => persistChanges('draft')}
            >
              {savingMode === 'draft' ? 'Saving...' : 'Save Draft'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={savingMode !== null}
              onClick={() => persistChanges('publish')}
            >
              {savingMode === 'publish' ? 'Publishing...' : 'Publish Changes'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              trailingIcon={<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => onOpenLiveSite(safeSlug)}
            >
              Open Live Site
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}
      {statusNotice && !error && (
        <div
          role="status"
          className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#065F46]"
        >
          {statusNotice}
        </div>
      )}

      {/* Split Visual Builder */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Controls Panel */}
        <div className="xl:col-span-5 space-y-4">
          <div className="grid grid-cols-5 gap-1 p-1 bg-[#ECEEF2] rounded-xl">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap text-center transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-[#111318] shadow-xs'
                    : 'text-[#5A6270] hover:text-[#111318]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'templates' && (
            <Card padding="md" className="space-y-5">
              <div className="space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-[#111318]">
                  Choose Website Template
                </h2>
                <div className="grid grid-cols-1 gap-2.5">
                  {WEBSITE_TEMPLATES.map((tpl) => {
                    const selected = (form.templateId || 'luxury') === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.id)}
                        className={`text-left p-3 rounded-xl border transition-all flex items-center gap-3 ${
                          selected
                            ? 'border-[#111318] bg-[#F8F9FB] ring-2 ring-[#111318]/10'
                            : 'border-[#E4E7EB] bg-white hover:border-[#BFC6D1]'
                        }`}
                      >
                        <div
                          className="w-16 h-12 rounded-lg border border-black/10 overflow-hidden shrink-0 flex flex-col"
                          style={{ backgroundColor: tpl.previewBg }}
                        >
                          <div className="h-3 w-full" style={{ backgroundColor: tpl.previewHeader }} />
                          <div className="flex-1 p-1.5 grid grid-cols-2 gap-1">
                            <div className="rounded-xs bg-white border border-black/5" />
                            <div className="rounded-xs bg-white border border-black/5" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#111318] truncate">{tpl.name}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
                          </div>
                          <p className="text-[11px] text-[#6E7785] line-clamp-1 mt-0.5">{tpl.tagline}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#F0F2F5] pt-4 space-y-4">
                <div>
                  <FieldLabel htmlFor="site-biz-name">Business Display Name</FieldLabel>
                  <Input
                    id="site-biz-name"
                    type="text"
                    value={form.businessDisplayName ?? ''}
                    onChange={(e) => setForm({ ...form, businessDisplayName: e.target.value })}
                    placeholder={organization.businessName}
                  />
                </div>

                <div>
                  <FieldLabel htmlFor="site-font">Typography Choice</FieldLabel>
                  <Select
                    id="site-font"
                    value={form.fontPairing || 'editorial'}
                    onChange={(e) =>
                      setForm({ ...form, fontPairing: e.target.value as WebsiteFontPairing })
                    }
                  >
                    {FONT_PAIRINGS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label} — {f.sample}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="site-brand-color">Primary Color</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Primary color picker"
                        value={HEX_COLOR_RE.test(form.brandColor) ? form.brandColor : '#111318'}
                        onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                        className="h-9 w-10 rounded-lg border border-[#D4D9E1] p-0.5 bg-white cursor-pointer"
                      />
                      <Input
                        id="site-brand-color"
                        type="text"
                        value={form.brandColor}
                        onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="site-accent-color">Accent Color</FieldLabel>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Accent color picker"
                        value={HEX_COLOR_RE.test(form.accentColor) ? form.accentColor : '#0F766E'}
                        onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                        className="h-9 w-10 rounded-lg border border-[#D4D9E1] p-0.5 bg-white cursor-pointer"
                      />
                      <Input
                        id="site-accent-color"
                        type="text"
                        value={form.accentColor}
                        onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Logo & Favicon uploads */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl border border-[#E4E7EB] bg-[#FAFAFB] space-y-2">
                    <span className="text-[11px] font-medium text-[#111318]">Website Logo</span>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => handleUpload(e, 'logoUrl', 180, 200_000)}
                    />
                    <div className="flex items-center gap-2">
                      {form.logoUrl && (
                        <img
                          src={form.logoUrl}
                          alt="Logo preview"
                          className="w-8 h-8 rounded-md object-contain bg-white border border-[#E4E7EB] p-0.5"
                        />
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<Upload className="w-3 h-3" />}
                        onClick={() => logoInputRef.current?.click()}
                      >
                        {form.logoUrl ? 'Replace' : 'Upload'}
                      </Button>
                      {form.logoUrl && (
                        <button
                          type="button"
                          aria-label="Remove logo"
                          onClick={() => setForm({ ...form, logoUrl: '' })}
                          className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl border border-[#E4E7EB] bg-[#FAFAFB] space-y-2">
                    <span className="text-[11px] font-medium text-[#111318]">Favicon</span>
                    <input
                      ref={faviconInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => handleUpload(e, 'faviconUrl', 64, 80_000)}
                    />
                    <div className="flex items-center gap-2">
                      {form.faviconUrl && (
                        <img
                          src={form.faviconUrl}
                          alt="Favicon preview"
                          className="w-7 h-7 rounded-md object-contain bg-white border border-[#E4E7EB] p-0.5"
                        />
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<Upload className="w-3 h-3" />}
                        onClick={() => faviconInputRef.current?.click()}
                      >
                        {form.faviconUrl ? 'Replace' : 'Upload'}
                      </Button>
                      {form.faviconUrl && (
                        <button
                          type="button"
                          aria-label="Remove favicon"
                          onClick={() => setForm({ ...form, faviconUrl: '' })}
                          className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {activeTab === 'sections' && (
            <Card padding="md" className="space-y-5">
              <div className="space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-[#111318]">
                  Reorder &amp; Toggle Sections
                </h2>
                <p className="text-xs text-[#6E7785]">
                  Arrange how sections appear on your homepage and hide any section instantly.
                </p>
                <div className="space-y-2">
                  {sectionList.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                        sec.visible ? 'bg-white border-[#E4E7EB]' : 'bg-[#F8F9FB] border-[#ECEEF1] opacity-65'
                      }`}
                    >
                      <span className="text-xs font-medium text-[#111318] truncate">{sec.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label={`Move ${sec.label} up`}
                          onClick={() => moveSection(idx, -1)}
                          className="p-1.5 rounded-md text-[#5A6270] hover:bg-[#F1F3F5] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sectionList.length - 1}
                          aria-label={`Move ${sec.label} down`}
                          onClick={() => moveSection(idx, 1)}
                          className="p-1.5 rounded-md text-[#5A6270] hover:bg-[#F1F3F5] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={sec.visible ? `Hide ${sec.label}` : `Show ${sec.label}`}
                          onClick={() => toggleSection(idx)}
                          className="p-1.5 rounded-md text-[#111318] hover:bg-[#F1F3F5]"
                        >
                          {sec.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#86909C]" />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#F0F2F5] pt-4 space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-[#111318]">
                  Header Navigation Links
                </h2>
                <div className="space-y-2">
                  {navList.map((link, idx) => (
                    <div key={link.id} className="flex items-center gap-2">
                      <Input
                        type="text"
                        aria-label={`Navigation label ${idx + 1}`}
                        value={link.label}
                        onChange={(e) => updateNavLink(idx, { label: e.target.value })}
                        className="text-xs"
                      />
                      <button
                        type="button"
                        aria-label={link.visible ? `Hide ${link.label} link` : `Show ${link.label} link`}
                        onClick={() => updateNavLink(idx, { visible: !link.visible })}
                        className="p-2 rounded-lg border border-[#E4E7EB] bg-white hover:bg-[#F8F9FA] shrink-0"
                      >
                        {link.visible ? <Eye className="w-3.5 h-3.5 text-[#111318]" /> : <EyeOff className="w-3.5 h-3.5 text-[#86909C]" />}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {activeTab === 'content' && (
            <Card padding="md" className="space-y-4">
              <h2 className="font-display text-sm font-semibold text-[#111318]">
                Hero, Featured &amp; About Copy
              </h2>

              <div className="space-y-2">
                <FieldLabel>Hero Background Image</FieldLabel>
                <input
                  ref={heroInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => handleUpload(e, 'heroImageUrl', 1200, 320_000)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Upload className="w-3.5 h-3.5" />}
                    onClick={() => heroInputRef.current?.click()}
                  >
                    {form.heroImageUrl ? 'Replace Hero Image' : 'Upload Hero Image'}
                  </Button>
                  {form.heroImageUrl && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setForm({ ...form, heroImageUrl: '' })}
                    >
                      Use Top Property Photo
                    </Button>
                  )}
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="site-headline">Hero Heading *</FieldLabel>
                <Input
                  id="site-headline"
                  type="text"
                  value={form.headline}
                  onChange={(e) => setForm({ ...form, headline: e.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="site-tagline">Hero Description</FieldLabel>
                <Textarea
                  id="site-tagline"
                  rows={2}
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel htmlFor="site-cta">Hero Button Text</FieldLabel>
                  <Input
                    id="site-cta"
                    type="text"
                    value={form.heroCtaText ?? 'Browse Properties'}
                    onChange={(e) => setForm({ ...form, heroCtaText: e.target.value })}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="site-featured-heading">Featured Heading</FieldLabel>
                  <Input
                    id="site-featured-heading"
                    type="text"
                    value={form.featuredHeading ?? 'Signature Residences'}
                    onChange={(e) => setForm({ ...form, featuredHeading: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="site-about">About Section</FieldLabel>
                <Textarea
                  id="site-about"
                  rows={4}
                  value={form.aboutText}
                  onChange={(e) => setForm({ ...form, aboutText: e.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="site-footer">Footer Tagline</FieldLabel>
                <Input
                  id="site-footer"
                  type="text"
                  value={form.footerText ?? ''}
                  onChange={(e) => setForm({ ...form, footerText: e.target.value })}
                />
              </div>
            </Card>
          )}

          {activeTab === 'contact' && (
            <Card padding="md" className="space-y-4">
              <h2 className="font-display text-sm font-semibold text-[#111318]">
                Contact Details &amp; Social Media
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel htmlFor="site-email">Contact Email</FieldLabel>
                  <Input
                    id="site-email"
                    type="email"
                    value={form.contactEmail}
                    onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="site-phone">Contact Phone</FieldLabel>
                  <Input
                    id="site-phone"
                    type="text"
                    value={form.contactPhone}
                    onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                    className="font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="site-address">Office Address</FieldLabel>
                  <Input
                    id="site-address"
                    type="text"
                    value={form.officeAddress}
                    onChange={(e) => setForm({ ...form, officeAddress: e.target.value })}
                  />
                </div>
              </div>

              <div className="border-t border-[#F0F2F5] pt-3 space-y-3">
                <p className="text-xs font-semibold text-[#111318]">Social Media Links (optional)</p>
                {(['instagram', 'facebook', 'linkedin', 'youtube', 'twitter', 'whatsapp'] as const).map(
                  (platform) => (
                    <div key={platform}>
                      <FieldLabel htmlFor={`soc-${platform}`} className="capitalize">
                        {platform === 'twitter' ? 'X / Twitter' : platform}
                      </FieldLabel>
                      <Input
                        id={`soc-${platform}`}
                        type="url"
                        value={form.socialLinks?.[platform] ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            socialLinks: {
                              ...form.socialLinks,
                              [platform]: e.target.value,
                            },
                          })
                        }
                        placeholder={`https://${platform === 'twitter' ? 'x.com' : `${platform}.com`}/youragency`}
                      />
                    </div>
                  )
                )}
              </div>
            </Card>
          )}

          {activeTab === 'seo' && (
            <Card padding="md" className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#F0F2F5] pb-3">
                <h2 className="font-display text-sm font-semibold text-[#111318]">
                  Domain, AI Assistant &amp; SEO
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.published}
                    onChange={(e) => setForm({ ...form, published: e.target.checked })}
                    className="rounded border-[#D4D9E1]"
                  />
                  <span>Site Live</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel htmlFor="site-slug">Website Slug *</FieldLabel>
                  <Input
                    id="site-slug"
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    onBlur={() => setForm((prev) => ({ ...prev, slug: sanitizeSlugInput(prev.slug) }))}
                    className="font-mono"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="site-custom-domain">Custom Domain</FieldLabel>
                  <Input
                    id="site-custom-domain"
                    type="text"
                    value={form.customDomain}
                    onChange={(e) => setForm({ ...form, customDomain: e.target.value })}
                    placeholder="properties.yourdomain.com"
                    className="font-mono"
                  />
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="site-widget">Connected AI Sales Assistant</FieldLabel>
                <Select
                  id="site-widget"
                  value={form.featuredWidgetId}
                  onChange={(e) => setForm({ ...form, featuredWidgetId: e.target.value })}
                >
                  {bots.map((bot) => (
                    <option key={bot.widgetId} value={bot.widgetId}>
                      {bot.botName} ({bot.enabled ? 'Active' : 'Disabled'})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="site-seo-title">SEO Page Title</FieldLabel>
                <Input
                  id="site-seo-title"
                  type="text"
                  value={form.seoTitle}
                  onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
                />
              </div>

              <div>
                <FieldLabel htmlFor="site-seo-desc">SEO Meta Description</FieldLabel>
                <Textarea
                  id="site-seo-desc"
                  rows={2}
                  value={form.seoDescription}
                  onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F0F2F5]">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Bot className="w-3.5 h-3.5" />}
                  onClick={() => onNavigate('bot')}
                >
                  Configure Chatbot
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Code2 className="w-3.5 h-3.5" />}
                  onClick={() => onNavigate('install')}
                >
                  Embed Script
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* Right: Sticky Live Visual Preview */}
        <aside className="xl:col-span-7 xl:sticky xl:top-20 space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-[#4E5663]">Live Preview</span>
              <span className="text-[11px] font-mono text-[#6E7785] truncate">{localPreviewPath}</span>
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#ECEEF2] rounded-lg border border-[#E4E7EB] shrink-0">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                aria-label="Desktop preview"
                className={`p-1.5 rounded-md ${
                  previewDevice === 'desktop' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('tablet')}
                aria-label="Tablet preview"
                className={`p-1.5 rounded-md ${
                  previewDevice === 'tablet' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <Tablet className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                aria-label="Mobile preview"
                className={`p-1.5 rounded-md ${
                  previewDevice === 'mobile' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className={`mx-auto bg-white border border-[#E4E7EB] rounded-2xl overflow-hidden shadow-lg transition-all duration-300 ${
              previewDevice === 'mobile'
                ? 'max-w-[360px]'
                : previewDevice === 'tablet'
                  ? 'max-w-[640px]'
                  : 'w-full'
            }`}
          >
            {/* Browser chrome */}
            <div className="h-8 px-3 bg-[#F3F4F6] border-b border-[#E4E7EB] flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D1D5DB]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#D1D5DB]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#D1D5DB]" />
              </div>
              <div className="flex-1 bg-white border border-[#E4E7EB] rounded-md px-2.5 py-0.5 text-[10px] font-mono text-[#6E7785] truncate">
                {fullPreviewUrl}
              </div>
            </div>

            <div className="max-h-[680px] overflow-y-auto">
              <PublicSiteRenderer
                site={previewSnapshot}
                filteredListings={activeListings}
                previewMode={previewDevice}
                compactPreview
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
