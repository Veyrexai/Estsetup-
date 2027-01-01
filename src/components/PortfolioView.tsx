import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CurrencyCode,
  FinancialTransaction,
  Organization,
  Property,
  PropertyDraft,
  PropertyImageItem,
  PropertyStatus,
  PropertyType,
  UsageMetric,
  WorkspaceMode,
} from '../types/domain';
import {
  derivePaymentStatus,
  filterAndSortProperties,
  formatCurrency,
  formatRelativeDate,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  type SortField,
  validatePropertyDraft,
} from '../lib/businessLogic';
import { getCoverImageUrl, normalizeCoverImages } from '../lib/imageUtils';
import {
  downloadFinancialStatementCsv,
  downloadFinancialStatementPdf,
  downloadPropertyListingsCsv,
  downloadPropertyListingsPdf,
} from '../lib/reportExport';
import { SEED_IMAGES } from '../data/seedData';
import { PropertyImage } from './PropertyImage';
import { PropertyImageUploader } from './PropertyImageUploader';
import { PropertyGallery } from './PropertyGallery';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  SegmentedTabs,
  Select,
  SlideOverDrawer,
  StatusTag,
  Textarea,
  type StatusTone,
} from './ui';

interface PortfolioViewProps {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  usage?: UsageMetric;
  currency: CurrencyCode;
  workspaceMode: WorkspaceMode;
  loading: boolean;
  openAddModalSignal: number;
  onAddProperty: (draft: PropertyDraft, images?: PropertyImageItem[]) => Promise<Property>;
  onUpdateProperty: (
    id: string,
    patch: Partial<PropertyDraft>,
    images?: PropertyImageItem[]
  ) => Promise<void>;
  onDeleteProperty: (id: string) => Promise<void>;
  onLoadPropertyImages: (propertyId: string, fallbackUrl?: string) => Promise<PropertyImageItem[]>;
  onAskAiAboutProperty: (prompt: string) => void;
  onNotifyExport?: (message: string) => void;
}

const EMPTY_DRAFT: PropertyDraft = {
  code: '',
  name: '',
  address: '',
  propertyType: 'House',
  moduleType: 'real_estate',
  bedrooms: undefined,
  bathrooms: undefined,
  price: 0,
  paidAmount: 0,
  status: 'Available',
  paymentStatus: 'Unpaid',
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  sellerName: '',
  sellerEmail: '',
  sellerPhone: '',
  description: '',
  landSize: '',
  floorArea: '',
  amenities: [],
  features: [],
  featured: false,
  published: true,
  imageUrl: SEED_IMAGES.oakStreet,
  imageCount: 0,
  soldMonth: '',
};

function statusTone(status: PropertyStatus): StatusTone {
  if (status === 'Sold') return 'accent';
  if (status === 'Reserved') return 'warning';
  return 'success';
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  organization,
  properties,
  transactions,
  usage,
  currency,
  workspaceMode,
  loading,
  openAddModalSignal,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onLoadPropertyImages,
  onAskAiAboutProperty,
  onNotifyExport,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PropertyStatus | 'All'>('All');
  const [typeFilter, setTypeFilter] = useState<PropertyType | 'All'>('All');
  const [sort, setSort] = useState<SortField>('updatedAt');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'filtered' | 'all'>('filtered');
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedGallery, setSelectedGallery] = useState<PropertyImageItem[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [draft, setDraft] = useState<PropertyDraft>(EMPTY_DRAFT);
  const [draftImages, setDraftImages] = useState<PropertyImageItem[]>([]);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Property | null>(null);
  const [deleting, setDeleting] = useState(false);

  const lastSignalRef = useRef(openAddModalSignal);
  useEffect(() => {
    if (openAddModalSignal !== lastSignalRef.current) {
      lastSignalRef.current = openAddModalSignal;
      openCreateModal();
    }
  });

  useEffect(() => {
    if (!exportMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setExportMenuOpen(false);
    }
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  const filtered = useMemo(
    () =>
      filterAndSortProperties(properties, {
        search,
        status: statusFilter,
        propertyType: typeFilter,
        sort,
      }),
    [properties, search, statusFilter, typeFilter, sort]
  );

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) ?? null,
    [properties, selectedPropertyId]
  );

  useEffect(() => {
    if (!selectedProperty) {
      setSelectedGallery([]);
      return;
    }
    let active = true;
    setGalleryLoading(true);
    onLoadPropertyImages(selectedProperty.id, selectedProperty.imageUrl)
      .then((imgs) => {
        if (active) setSelectedGallery(imgs);
      })
      .catch(() => {
        if (active) setSelectedGallery([]);
      })
      .finally(() => {
        if (active) setGalleryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProperty, onLoadPropertyImages]);

  function openCreateModal() {
    setEditingProperty(null);
    setDraft({
      ...EMPTY_DRAFT,
      code: String(101 + properties.length),
      imageUrl: '',
    });
    setDraftImages([]);
    setFormErrors([]);
    setFormOpen(true);
  }

  async function openEditModal(prop: Property) {
    setEditingProperty(prop);
    const { id: _i, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prop;
    setDraft({
      ...EMPTY_DRAFT,
      ...rest,
      sellerName: rest.sellerName ?? '',
      sellerEmail: rest.sellerEmail ?? '',
      sellerPhone: rest.sellerPhone ?? '',
    });
    setFormErrors([]);
    setFormOpen(true);
    const loaded = await onLoadPropertyImages(prop.id, prop.imageUrl).catch(() => []);
    setDraftImages(normalizeCoverImages(loaded));
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    const errors = validatePropertyDraft(draft);
    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }
    setSubmitting(true);
    setFormErrors([]);
    try {
      const normalizedImages = normalizeCoverImages(draftImages);
      const coverUrl =
        normalizedImages.length > 0
          ? getCoverImageUrl(normalizedImages, draft.imageUrl)
          : draft.imageUrl;

      const normalized: PropertyDraft = {
        ...draft,
        imageUrl: coverUrl,
        imageCount: normalizedImages.length > 0 ? normalizedImages.length : coverUrl ? 1 : 0,
        paymentStatus: derivePaymentStatus(draft.price, draft.paidAmount),
      };
      if (editingProperty) {
        await onUpdateProperty(editingProperty.id, normalized, normalizedImages);
      } else {
        await onAddProperty(normalized, normalizedImages);
      }
      setFormOpen(false);
      setEditingProperty(null);
      setDraftImages([]);
    } catch (err) {
      setFormErrors([err instanceof Error ? err.message : 'Unable to save property.']);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteProperty(deleteTarget.id);
      if (selectedPropertyId === deleteTarget.id) setSelectedPropertyId(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return <LoadingSkeleton preset="cards" />;
  }

  const computedPaymentStatus = derivePaymentStatus(draft.price, draft.paidAmount);

  const hasActiveFilter = Boolean(search.trim() || statusFilter !== 'All' || typeFilter !== 'All');
  const exportProperties = exportScope === 'filtered' ? filtered : properties;
  const exportFilterSummary =
    exportScope === 'all' || !hasActiveFilter
      ? 'All portfolio properties'
      : [
          statusFilter !== 'All' ? `Status: ${statusFilter}` : '',
          typeFilter !== 'All' ? `Type: ${typeFilter}` : '',
          search.trim() ? `Search: "${search.trim()}"` : '',
        ]
          .filter(Boolean)
          .join(' · ');

  function handlePortfolioExport(
    kind: 'listings_csv' | 'listings_pdf' | 'statement_csv' | 'statement_pdf'
  ) {
    let file = '';
    if (kind === 'listings_csv') {
      file = downloadPropertyListingsCsv({
        organization,
        properties: exportProperties,
        filterSummary: exportFilterSummary,
      });
    } else if (kind === 'listings_pdf') {
      file = downloadPropertyListingsPdf({
        organization,
        properties: exportProperties,
        filterSummary: exportFilterSummary,
      });
    } else if (kind === 'statement_csv') {
      file = downloadFinancialStatementCsv({
        organization,
        properties: exportProperties,
        transactions,
        usage,
        period: 'all',
      });
    } else {
      file = downloadFinancialStatementPdf({
        organization,
        properties: exportProperties,
        transactions,
        usage,
        period: 'all',
      });
    }
    setExportMenuOpen(false);
    onNotifyExport?.(`Downloaded ${file}`);
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Core Workspace"
        title="My Properties"
        description="Manage residential and commercial listings, upload up to 10 compressed photos per property, and keep Available/Reserved inventory synced with your storefront."
        nextStep="Select any property card to inspect its photo gallery and payment progress, or export listings to CSV/PDF."
        actions={
          <>
            <div className="relative" ref={exportMenuRef}>
              <Button
                variant="secondary"
                size="sm"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                aria-label="Export portfolio reports"
                leadingIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                trailingIcon={<ChevronDown className="w-3.5 h-3.5 text-[#6E7785]" aria-hidden="true" />}
                onClick={() => setExportMenuOpen((prev) => !prev)}
              >
                Export
              </Button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Portfolio export options"
                  className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] z-50 bg-white border border-[#E4E7EB] rounded-2xl shadow-xl p-3 space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#6E7785]">Export scope</div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F4F7] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setExportScope('filtered')}
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors ${
                          exportScope === 'filtered'
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-[#6E7785] hover:text-[#111318]'
                        }`}
                      >
                        Current view ({filtered.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportScope('all')}
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors ${
                          exportScope === 'all'
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-[#6E7785] hover:text-[#111318]'
                        }`}
                      >
                        All ({properties.length})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#F0F2F5]">
                    <div className="text-[11px] font-medium text-[#6E7785] px-1">Property listings</div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('listings_csv')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F5F6F8] flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                        Listings CSV
                      </span>
                      <span className="text-[11px] text-[#6E7785] font-mono">.csv</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('listings_pdf')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F5F6F8] flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Download className="w-3.5 h-3.5 text-[#111318]" aria-hidden="true" />
                        Listings PDF Report
                      </span>
                      <span className="text-[11px] text-[#6E7785] font-mono">.pdf</span>
                    </button>
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#F0F2F5]">
                    <div className="text-[11px] font-medium text-[#6E7785] px-1">
                      Financial statement
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('statement_csv')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F5F6F8] flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <FileText className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                        Financial Statement CSV
                      </span>
                      <span className="text-[11px] text-[#6E7785] font-mono">.csv</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('statement_pdf')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F5F6F8] flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Download className="w-3.5 h-3.5 text-[#111318]" aria-hidden="true" />
                        Financial Statement PDF
                      </span>
                      <span className="text-[11px] text-[#6E7785] font-mono">.pdf</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={openCreateModal}
            >
              Add property
            </Button>
          </>
        }
      />

      {/* Search & Filters */}
      <section className="flex flex-col gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="portfolio-search" className="sr-only">
              Search properties
            </label>
            <Input
              id="portfolio-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, address, or client..."
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <Select
              id="type-filter"
              aria-label="Filter by property type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as PropertyType | 'All')}
              className="w-auto min-w-[140px] pr-8 text-xs font-medium"
            >
              <option value="All">All types</option>
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>

            <Select
              id="sort-select"
              aria-label="Sort properties"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortField)}
              className="w-auto min-w-[178px] pr-8 text-xs font-medium"
            >
              <option value="updatedAt">Recently updated</option>
              <option value="priceDesc">Price: high to low</option>
              <option value="priceAsc">Price: low to high</option>
              <option value="nameAsc">Name: A to Z</option>
            </Select>

            <div className="inline-flex items-center p-1 bg-[#ECEEF2] rounded-xl border border-[#E4E7EB]">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'grid' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'table' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <SegmentedTabs
            ariaLabel="Property status filter"
            value={statusFilter}
            onChange={setStatusFilter}
            options={(['All', ...PROPERTY_STATUSES] as const).map((status) => ({
              id: status,
              label: status,
              count:
                status === 'All'
                  ? properties.length
                  : properties.filter((p) => p.status === status).length,
            }))}
          />

          <span className="text-xs text-[#6E7785] tabular-nums whitespace-nowrap">
            Showing {filtered.length} of {properties.length}{' '}
            {properties.length === 1 ? 'property' : 'properties'}
          </span>
        </div>
      </section>

      {/* Listings Content */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 className="w-5 h-5" aria-hidden="true" />}
          title={properties.length === 0 ? 'No properties yet' : 'No matching properties'}
          description={
            properties.length === 0
              ? 'Add your first property with up to 10 photos, or tell AI Assistant: "Add a property at 25 Lake Road for $200,000."'
              : 'Try adjusting your search query or clearing the status and type filters.'
          }
          action={
            properties.length === 0 ? (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                Add first property
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('All');
                  setTypeFilter('All');
                }}
              >
                Clear filters
              </Button>
            )
          }
        />
      ) : viewMode === 'grid' ? (
        <section
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          data-testid="portfolio-grid"
        >
          {filtered.map((prop) => {
            const photoCount = prop.imageCount ?? (prop.imageUrl ? 1 : 0);
            return (
              <article
                key={prop.id}
                className="bg-white rounded-2xl border border-[#E4E7EB] overflow-hidden flex flex-col hover:border-[#BFC6D1] transition-all duration-200 group"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPropertyId(prop.id)}
                  className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[#ECEEF2] overflow-hidden">
                    <PropertyImage
                      src={prop.imageUrl}
                      alt={prop.name}
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {prop.featured && (
                        <span className="px-2 py-0.5 rounded-md bg-[#111318]/85 text-white text-[10px] font-medium backdrop-blur-md">
                          Featured
                        </span>
                      )}
                      {prop.published === false && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7]/95 text-[#92400E] text-[10px] font-medium border border-[#FDE68A]">
                          Private
                        </span>
                      )}
                    </div>
                    {photoCount > 1 && (
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111318]/75 text-white text-[10px] font-mono tabular-nums backdrop-blur-md">
                        <Camera className="w-3 h-3" aria-hidden="true" />
                        {photoCount}
                      </span>
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-[#111318] truncate">
                        {prop.name}
                      </h3>
                      <span className="font-mono text-xs text-[#6E7785] shrink-0">#{prop.code}</span>
                    </div>
                    <p className="text-xs text-[#6E7785] truncate">{prop.address}</p>
                    <div className="pt-2.5 border-t border-[#F0F2F5] flex items-center justify-between gap-2">
                      <span className="font-display text-base font-semibold text-[#111318] tabular-nums">
                        {formatCurrency(prop.price, currency)}
                      </span>
                      <div className="flex items-center gap-2 text-xs">
                        <StatusTag tone={statusTone(prop.status)}>{prop.status}</StatusTag>
                        <span className="text-[#6E7785]">{prop.paymentStatus}</span>
                      </div>
                    </div>
                  </div>
                </button>
                <div className="px-4 py-2.5 bg-[#FAFAFB] border-t border-[#F0F2F5] flex items-center justify-between text-xs">
                  <span className="text-[#6E7785] truncate">
                    {prop.propertyType}
                    {typeof prop.bedrooms === 'number' && prop.bedrooms > 0 ? ` · ${prop.bedrooms} BR` : ''}
                    {typeof prop.bathrooms === 'number' && prop.bathrooms > 0 ? ` · ${prop.bathrooms} BA` : ''}
                    {prop.clientName ? ` · ${prop.clientName}` : ''}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(prop)}
                      aria-label={`Edit ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-lg hover:bg-white transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prop)}
                      aria-label={`Delete ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#DC2626] rounded-lg hover:bg-white transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785] bg-[#FAFAFB]">
                <th className="py-3 px-4">Property</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F5] text-sm">
              {filtered.map((prop) => (
                <tr key={prop.id} className="hover:bg-[#F8F9FB] transition-colors">
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => setSelectedPropertyId(prop.id)}
                      className="text-left flex items-center gap-3"
                    >
                      <div className="w-12 h-9 rounded-lg overflow-hidden shrink-0 bg-[#ECEEF2]">
                        <PropertyImage src={prop.imageUrl} alt={prop.name} className="w-full h-full" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium text-[#111318]">
                          {prop.name}{' '}
                          <span className="font-mono text-xs text-[#6E7785] font-normal">
                            #{prop.code}
                          </span>
                        </div>
                        <div className="text-xs text-[#6E7785] truncate max-w-xs">{prop.address}</div>
                      </div>
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#4E5663]">{prop.propertyType}</td>
                  <td className="py-3 px-4">
                    <StatusTag tone={statusTone(prop.status)}>{prop.status}</StatusTag>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#4E5663] tabular-nums">{prop.paymentStatus}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-medium text-[#111318] tabular-nums">
                    {formatCurrency(prop.price, currency)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditModal(prop)}
                      aria-label={`Edit ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#111318]"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prop)}
                      aria-label={`Delete ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#DC2626] ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Property Details Drawer with Full Multi-Image Gallery & Lightbox */}
      <SlideOverDrawer
        open={Boolean(selectedProperty)}
        onClose={() => setSelectedPropertyId(null)}
        title={selectedProperty?.name || ''}
        subtitle={
          selectedProperty
            ? `Property #${selectedProperty.code} · ${selectedGallery.length || 1} ${
                (selectedGallery.length || 1) === 1 ? 'photo' : 'photos'
              }`
            : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          selectedProperty && (
            <div className="w-full flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDeleteTarget(selectedProperty)}
                className="text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]"
              >
                Delete
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const prop = selectedProperty;
                  setSelectedPropertyId(null);
                  openEditModal(prop);
                }}
              >
                Edit property
              </Button>
            </div>
          )
        }
      >
        {selectedProperty && (
          <div className="space-y-6">
            {galleryLoading ? (
              <div className="aspect-[16/10] w-full rounded-2xl est-skeleton" />
            ) : (
              <PropertyGallery
                images={selectedGallery}
                fallbackUrl={selectedProperty.imageUrl}
                propertyName={selectedProperty.name}
              />
            )}

            <div className="flex items-end justify-between gap-4">
              <div>
                <span className="text-xs text-[#6E7785]">Listing price</span>
                <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">
                  {formatCurrency(selectedProperty.price, currency)}
                </div>
              </div>
              <div className="text-right space-y-1">
                <StatusTag tone={statusTone(selectedProperty.status)}>
                  {selectedProperty.status}
                </StatusTag>
                <div className="text-xs text-[#6E7785]">{selectedProperty.paymentStatus}</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#6E7785]">Collected payments</span>
                <span className="font-mono text-[#111318] tabular-nums">
                  {formatCurrency(selectedProperty.paidAmount, currency)} /{' '}
                  {formatCurrency(selectedProperty.price, currency)}
                </span>
              </div>
              <div className="h-2 bg-[#ECEEF2] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                  style={{
                    width: `${
                      selectedProperty.price > 0
                        ? Math.min(
                            100,
                            Math.round((selectedProperty.paidAmount / selectedProperty.price) * 100)
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 py-4 border-y border-[#F0F2F5] text-xs">
              <div>
                <dt className="text-[#6E7785]">Address</dt>
                <dd className="mt-1 font-medium text-[#111318]">{selectedProperty.address}</dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Property type</dt>
                <dd className="mt-1 font-medium text-[#111318]">
                  {selectedProperty.propertyType}
                  {typeof selectedProperty.bedrooms === 'number' && selectedProperty.bedrooms > 0
                    ? ` · ${selectedProperty.bedrooms} Bedrooms`
                    : ''}
                  {typeof selectedProperty.bathrooms === 'number' && selectedProperty.bathrooms > 0
                    ? ` · ${selectedProperty.bathrooms} Bathrooms`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Buyer / Client</dt>
                <dd className="mt-1 font-medium text-[#111318]">
                  {selectedProperty.clientName || 'Unassigned'}
                </dd>
              </div>
              <div>
                <dt className="text-[#6E7785]">Last updated</dt>
                <dd className="mt-1 font-medium text-[#111318] tabular-nums">
                  {formatRelativeDate(selectedProperty.updatedAt)}
                </dd>
              </div>
              {selectedProperty.clientEmail && (
                <div>
                  <dt className="text-[#6E7785]">Client email</dt>
                  <dd className="mt-1 text-[#111318] truncate">{selectedProperty.clientEmail}</dd>
                </div>
              )}
              {selectedProperty.clientPhone && (
                <div>
                  <dt className="text-[#6E7785]">Client phone</dt>
                  <dd className="mt-1 font-mono text-[#111318]">{selectedProperty.clientPhone}</dd>
                </div>
              )}
              {selectedProperty.sellerName && (
                <div>
                  <dt className="text-[#6E7785]">Seller</dt>
                  <dd className="mt-1 font-medium text-[#111318]">{selectedProperty.sellerName}</dd>
                </div>
              )}
              {selectedProperty.sellerPhone && (
                <div>
                  <dt className="text-[#6E7785]">Seller phone</dt>
                  <dd className="mt-1 font-mono text-[#111318]">{selectedProperty.sellerPhone}</dd>
                </div>
              )}
            </dl>

            {selectedProperty.description && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-medium text-[#6E7785]">Description</h3>
                <p className="text-sm text-[#4E5663] leading-relaxed">
                  {selectedProperty.description}
                </p>
              </div>
            )}

            <Button
              variant="secondary"
              size="md"
              leadingIcon={<MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                const name = selectedProperty.name;
                setSelectedPropertyId(null);
                onAskAiAboutProperty(`What is the current status and balance of ${name}?`);
              }}
              className="w-full"
            >
              Update or query via AI Assistant
            </Button>
          </div>
        )}
      </SlideOverDrawer>

      {/* Organized 5-Section Add / Edit Property Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProperty ? 'Edit property' : 'Add property'}
        subtitle="Complete the details below and upload up to 10 photos."
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="property-editor-form" variant="primary" disabled={submitting}>
              {submitting ? 'Saving...' : editingProperty ? 'Save changes' : 'Create property'}
            </Button>
          </>
        }
      >
        <form id="property-editor-form" onSubmit={handleSaveForm} className="space-y-6">
          {formErrors.length > 0 && <ErrorBanner message={formErrors.join(' ')} />}

          {/* 1. PROPERTY INFORMATION */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-[#111318] border-b border-[#F0F2F5] pb-2 w-full">
              1. Property Information
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-name">Property name *</FieldLabel>
                <Input
                  id="prop-name"
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. 25 Lake Road"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-address">Address *</FieldLabel>
                <Input
                  id="prop-address"
                  type="text"
                  value={draft.address}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  placeholder="25 Lake Road, Austin, TX"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-code">Property code</FieldLabel>
                <Input
                  id="prop-code"
                  type="text"
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  placeholder="107"
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-type">Property type</FieldLabel>
                <Select
                  id="prop-type"
                  value={draft.propertyType}
                  onChange={(e) =>
                    setDraft({ ...draft, propertyType: e.target.value as PropertyType })
                  }
                >
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="prop-bedrooms">Bedrooms</FieldLabel>
                <Input
                  id="prop-bedrooms"
                  type="number"
                  min="0"
                  max="100"
                  value={draft.bedrooms ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      bedrooms: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                    })
                  }
                  placeholder="e.g. 3"
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-bathrooms">Bathrooms</FieldLabel>
                <Input
                  id="prop-bathrooms"
                  type="number"
                  min="0"
                  max="100"
                  value={draft.bathrooms ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      bathrooms: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                    })
                  }
                  placeholder="e.g. 2"
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-land-size">Land Size</FieldLabel>
                <Input
                  id="prop-land-size"
                  type="text"
                  value={draft.landSize ?? ''}
                  onChange={(e) => setDraft({ ...draft, landSize: e.target.value })}
                  placeholder="e.g. 6,800 sq ft or 0.25 acres"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-floor-area">Floor Area</FieldLabel>
                <Input
                  id="prop-floor-area"
                  type="text"
                  value={draft.floorArea ?? ''}
                  onChange={(e) => setDraft({ ...draft, floorArea: e.target.value })}
                  placeholder="e.g. 3,150 sq ft"
                />
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-amenities">Amenities (comma-separated)</FieldLabel>
                <Input
                  id="prop-amenities"
                  type="text"
                  value={(draft.amenities ?? []).join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      amenities: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .slice(0, 25),
                    })
                  }
                  placeholder="Pool, EV Charging, Two-Car Garage, Smart Climate"
                />
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-features">Key Features (comma-separated)</FieldLabel>
                <Input
                  id="prop-features"
                  type="text"
                  value={(draft.features ?? []).join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      features: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .slice(0, 25),
                    })
                  }
                  placeholder="Double-height ceilings, Oak flooring, Panoramic view"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.featured)}
                    onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
                    className="rounded border-[#D4D9E1] text-[#111318]"
                  />
                  <span>Feature on public website homepage</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.published !== false}
                    onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
                    className="rounded border-[#D4D9E1] text-[#111318]"
                  />
                  <span>Published on website (uncheck to keep private)</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-desc">Description</FieldLabel>
                <Textarea
                  id="prop-desc"
                  rows={3}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Architectural highlights, square footage, neighborhood, or terms..."
                />
              </div>
            </div>
          </fieldset>

          {/* 2. FINANCIAL INFORMATION */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-[#111318] border-b border-[#F0F2F5] pb-2 w-full">
              2. Financial Information
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <FieldLabel htmlFor="prop-price">Price ({currency}) *</FieldLabel>
                <Input
                  id="prop-price"
                  type="number"
                  min="0"
                  step="1"
                  value={draft.price}
                  onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-paid">Paid amount ({currency})</FieldLabel>
                <Input
                  id="prop-paid"
                  type="number"
                  min="0"
                  step="1"
                  value={draft.paidAmount}
                  onChange={(e) => setDraft({ ...draft, paidAmount: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
            </div>
            <p className="text-xs text-[#6E7785]">
              Calculated payment status:{' '}
              <span className="font-semibold text-[#111318]">{computedPaymentStatus}</span>
            </p>
          </fieldset>

          {/* 3. PROPERTY STATUS */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-[#111318] border-b border-[#F0F2F5] pb-2 w-full">
              3. Property Status
            </legend>
            <div className="grid grid-cols-3 gap-2 pt-1">
              {PROPERTY_STATUSES.map((status) => {
                const active = draft.status === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setDraft({ ...draft, status })}
                    className={`h-9.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#111318] text-white border-[#111318]'
                        : 'bg-white text-[#4E5663] border-[#D4D9E1] hover:border-[#111318]'
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* 4. MEDIA */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-[#111318] border-b border-[#F0F2F5] pb-2 w-full">
              4. Media (Up to 10 Photos)
            </legend>
            <div className="pt-1">
              <PropertyImageUploader
                images={draftImages}
                onChange={setDraftImages}
                storageMode={workspaceMode}
              />
            </div>
          </fieldset>

          {/* 5. CONTACT */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-[#111318] border-b border-[#F0F2F5] pb-2 w-full">
              5. Buyer &amp; Seller Contacts
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <FieldLabel htmlFor="prop-client-name">Buyer / client name</FieldLabel>
                <Input
                  id="prop-client-name"
                  type="text"
                  value={draft.clientName}
                  onChange={(e) => setDraft({ ...draft, clientName: e.target.value })}
                  placeholder="Optional"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-client-phone">Buyer / client phone</FieldLabel>
                <Input
                  id="prop-client-phone"
                  type="tel"
                  value={draft.clientPhone}
                  onChange={(e) => setDraft({ ...draft, clientPhone: e.target.value })}
                  placeholder="Optional"
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-client-email">Buyer / client email</FieldLabel>
                <Input
                  id="prop-client-email"
                  type="email"
                  value={draft.clientEmail}
                  onChange={(e) => setDraft({ ...draft, clientEmail: e.target.value })}
                  placeholder="Optional"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-seller-name">Seller / owner name</FieldLabel>
                <Input
                  id="prop-seller-name"
                  type="text"
                  value={draft.sellerName ?? ''}
                  onChange={(e) => setDraft({ ...draft, sellerName: e.target.value })}
                  placeholder="Optional"
                />
              </div>
              <div>
                <FieldLabel htmlFor="prop-seller-phone">Seller phone</FieldLabel>
                <Input
                  id="prop-seller-phone"
                  type="tel"
                  value={draft.sellerPhone ?? ''}
                  onChange={(e) => setDraft({ ...draft, sellerPhone: e.target.value })}
                  placeholder="Optional"
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="prop-seller-email">Seller email</FieldLabel>
                <Input
                  id="prop-seller-email"
                  type="email"
                  value={draft.sellerEmail ?? ''}
                  onChange={(e) => setDraft({ ...draft, sellerEmail: e.target.value })}
                  placeholder="Optional"
                />
              </div>
            </div>
          </fieldset>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete property?"
        description={
          deleteTarget
            ? `Permanently remove ${deleteTarget.name} (#${deleteTarget.code}) and its uploaded photos from your portfolio?`
            : ''
        }
        confirmLabel="Delete property"
        busy={deleting}
      />
    </div>
  );
};
