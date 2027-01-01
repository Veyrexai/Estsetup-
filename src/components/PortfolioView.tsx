import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
  X,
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
  imageUrl: SEED_IMAGES.oakStreet,
  imageCount: 0,
  soldMonth: '',
};

function statusTextClass(status: PropertyStatus): string {
  if (status === 'Sold') return 'text-[#0F766E] font-medium';
  if (status === 'Reserved') return 'text-[#B45309] font-medium';
  return 'text-[#111318] font-medium';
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

  // Load full multi-image gallery when opening property details drawer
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
      // Preserve entered form values and uploaded images on failure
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
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true">
        <div className="h-11 bg-[#E5E7EB]/80 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 bg-[#E5E7EB]/80 rounded-2xl" />
          ))}
        </div>
      </div>
    );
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
      {/* Toolbar */}
      <section className="relative z-30 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#86909C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="portfolio-search" className="sr-only">
              Search properties
            </label>
            <input
              id="portfolio-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, address, or client..."
              className="w-full h-10 pl-10 pr-3 text-sm bg-white/85 backdrop-blur-sm border border-[#DCE1E8] rounded-xl text-[#111318] placeholder:text-[#86909C] focus:outline-none focus:border-[#111318] focus:bg-white transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <label htmlFor="type-filter" className="sr-only">
              Filter by property type
            </label>
            <select
              id="type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as PropertyType | 'All')}
              className="h-10 px-3 text-xs font-medium bg-white/85 border border-[#DCE1E8] rounded-xl text-[#111318] focus:outline-none focus:border-[#111318]"
            >
              <option value="All">All types</option>
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <label htmlFor="sort-select" className="sr-only">
              Sort properties
            </label>
            <select
              id="sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortField)}
              className="h-10 px-3 text-xs font-medium bg-white/85 border border-[#DCE1E8] rounded-xl text-[#111318] focus:outline-none focus:border-[#111318]"
            >
              <option value="updatedAt">Recently updated</option>
              <option value="priceDesc">Price: high to low</option>
              <option value="priceAsc">Price: low to high</option>
              <option value="nameAsc">Name: A to Z</option>
            </select>

            <div className="flex items-center p-0.5 bg-[#E9ECF1]/80 rounded-xl border border-white/60">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-2 rounded-lg transition-all cursor-pointer ${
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
                className={`p-2 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6E7785]'
                }`}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                aria-label="Export portfolio reports"
                className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white/85 border border-[#DCE1E8] rounded-xl text-[#111318] hover:border-[#111318] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#6E7785]" aria-hidden="true" />
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Portfolio export options"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] z-50 bg-white border border-[#DCE1E8] rounded-2xl shadow-xl p-3 space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7785]">
                      Export scope
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F4F7] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setExportScope('filtered')}
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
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
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                          exportScope === 'all'
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-[#6E7785] hover:text-[#111318]'
                        }`}
                      >
                        All ({properties.length})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#ECEEF2]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7785] px-1">
                      Property listings
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('listings_csv')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F4F6F9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                        Listings CSV
                      </span>
                      <span className="text-[11px] text-[#6E7785]">.csv</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('listings_pdf')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F4F6F9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Download className="w-3.5 h-3.5 text-[#111318]" aria-hidden="true" />
                        Listings PDF Report
                      </span>
                      <span className="text-[11px] text-[#6E7785]">.pdf</span>
                    </button>
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#ECEEF2]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7785] px-1">
                      Financial statement
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('statement_csv')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F4F6F9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <FileText className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                        Financial Statement CSV
                      </span>
                      <span className="text-[11px] text-[#6E7785]">.csv</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortfolioExport('statement_pdf')}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-[#111318] hover:bg-[#F4F6F9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Download className="w-3.5 h-3.5 text-[#111318]" aria-hidden="true" />
                        Financial Statement PDF
                      </span>
                      <span className="text-[11px] text-[#6E7785]">.pdf</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#E9ECF1]/80 rounded-xl border border-white/60 overflow-x-auto max-w-full"
            role="tablist"
            aria-label="Property status filter"
          >
            {(['All', ...PROPERTY_STATUSES] as const).map((status) => {
              const active = statusFilter === status;
              const count =
                status === 'All'
                  ? properties.length
                  : properties.filter((p) => p.status === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#4E5663] hover:text-[#111318]'
                  }`}
                >
                  {status} <span className="tabular-nums opacity-70 ml-0.5">{count}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs text-[#6E7785] tabular-nums whitespace-nowrap">
            Showing {filtered.length} of {properties.length}{' '}
            {properties.length === 1 ? 'property' : 'properties'}
          </span>
        </div>
      </section>

      {/* Empty States */}
      {filtered.length === 0 ? (
        <section className="glass-surface rounded-2xl p-12 text-center space-y-3">
          <h3 className="text-base font-semibold text-[#111318]">
            {properties.length === 0 ? 'No properties yet' : 'No matching properties'}
          </h3>
          <p className="text-sm text-[#6E7785] max-w-md mx-auto">
            {properties.length === 0
              ? 'Add your first property with up to 10 photos, or tell AI Chat: "Add a property at 25 Lake Road for $200,000."'
              : 'Try adjusting your search query or clearing the status and type filters.'}
          </p>
          <div className="pt-2">
            {properties.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] cursor-pointer"
              >
                Add first property
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('All');
                  setTypeFilter('All');
                }}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] bg-white rounded-xl hover:bg-[#F8F9FA] cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </section>
      ) : viewMode === 'grid' ? (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="portfolio-grid">
          {filtered.map((prop) => {
            const photoCount = prop.imageCount ?? (prop.imageUrl ? 1 : 0);
            return (
              <article
                key={prop.id}
                className="glass-surface rounded-2xl overflow-hidden flex flex-col hover:shadow-lg transition-all duration-200 group"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPropertyId(prop.id)}
                  className="block w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
                >
                  {/* ONE primary cover image per portfolio card */}
                  <div className="relative aspect-[4/3] w-full bg-[#ECEEF2] overflow-hidden">
                    <PropertyImage
                      src={prop.imageUrl}
                      alt={prop.name}
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {photoCount > 1 && (
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#111318]/70 text-white text-[10px] font-mono tabular-nums backdrop-blur-md">
                        <Camera className="w-3 h-3" aria-hidden="true" />
                        {photoCount}
                      </span>
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-[#111318] truncate">{prop.name}</h3>
                      <span className="font-mono text-xs text-[#6E7785] shrink-0">#{prop.code}</span>
                    </div>
                    <p className="text-xs text-[#6E7785] truncate">{prop.address}</p>
                    <div className="pt-2 border-t border-[#ECEEF2] flex items-center justify-between gap-2">
                      <span className="font-display text-base font-semibold text-[#111318] tabular-nums">
                        {formatCurrency(prop.price, currency)}
                      </span>
                      <span className="text-xs text-[#6E7785] whitespace-nowrap">
                        <span className={statusTextClass(prop.status)}>{prop.status}</span>
                        <span className="mx-1.5 text-[#CBD2DB]" aria-hidden="true">
                          ·
                        </span>
                        <span>{prop.paymentStatus}</span>
                      </span>
                    </div>
                  </div>
                </button>
                <div className="px-4 py-2.5 bg-white/50 border-t border-[#ECEEF2] flex items-center justify-between text-xs">
                  <span className="text-[#6E7785] truncate">
                    {prop.propertyType}
                    {prop.clientName ? ` · ${prop.clientName}` : ''}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(prop)}
                      aria-label={`Edit ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-lg hover:bg-white transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prop)}
                      aria-label={`Delete ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#B91C1C] rounded-lg hover:bg-white transition-colors cursor-pointer"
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
        <section className="glass-surface rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785]">
                <th className="py-3 px-4">Property</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2] text-sm">
              {filtered.map((prop) => (
                <tr key={prop.id} className="hover:bg-white/60 transition-colors">
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => setSelectedPropertyId(prop.id)}
                      className="text-left flex items-center gap-3 cursor-pointer"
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
                  <td className={`py-3 px-4 text-xs ${statusTextClass(prop.status)}`}>
                    {prop.status}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#4E5663] tabular-nums">
                    {prop.paymentStatus}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-medium text-[#111318] tabular-nums">
                    {formatCurrency(prop.price, currency)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditModal(prop)}
                      aria-label={`Edit ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#111318] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prop)}
                      aria-label={`Delete ${prop.name}`}
                      className="p-1.5 text-[#6E7785] hover:text-[#B91C1C] cursor-pointer ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Property Details Drawer with Full Multi-Image Gallery & Lightbox */}
      {selectedProperty && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/40 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${selectedProperty.name}`}
          onClick={() => setSelectedPropertyId(null)}
        >
          <div
            className="w-full max-w-xl bg-white/95 backdrop-blur-xl h-full overflow-y-auto shadow-2xl animate-panel-in flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 glass-nav border-b px-6 py-4 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-[#111318] truncate">
                  {selectedProperty.name}
                </h2>
                <p className="text-xs text-[#6E7785] font-mono">
                  Property #{selectedProperty.code} · {selectedGallery.length || 1}{' '}
                  {(selectedGallery.length || 1) === 1 ? 'photo' : 'photos'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPropertyId(null)}
                aria-label="Close property details"
                className="p-2 text-[#6E7785] hover:text-[#111318] rounded-xl hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {galleryLoading ? (
                <div className="aspect-[16/10] w-full rounded-2xl bg-[#ECEEF2] animate-pulse" />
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
                <div className="text-right">
                  <span className={`text-sm ${statusTextClass(selectedProperty.status)}`}>
                    {selectedProperty.status}
                  </span>
                  <div className="text-xs text-[#6E7785] mt-0.5">{selectedProperty.paymentStatus}</div>
                </div>
              </div>

              {/* Payment progress */}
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

              {/* Metadata Grid */}
              <dl className="grid grid-cols-2 gap-4 py-4 border-y border-[#ECEEF2] text-xs">
                <div>
                  <dt className="text-[#6E7785]">Address</dt>
                  <dd className="mt-1 font-medium text-[#111318]">{selectedProperty.address}</dd>
                </div>
                <div>
                  <dt className="text-[#6E7785]">Property type</dt>
                  <dd className="mt-1 font-medium text-[#111318]">{selectedProperty.propertyType}</dd>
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

              <button
                type="button"
                onClick={() => {
                  const name = selectedProperty.name;
                  setSelectedPropertyId(null);
                  onAskAiAboutProperty(`What is the current status and balance of ${name}?`);
                }}
                className="w-full py-2.5 px-4 text-xs font-medium bg-[#F4F5F7] border border-[#E4E7EB] text-[#111318] rounded-xl hover:bg-[#EBEDF0] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Update or query via AI Chat</span>
              </button>
            </div>

            <div className="sticky bottom-0 glass-nav border-t px-6 py-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedProperty)}
                className="px-4 py-2 text-xs font-medium text-[#B91C1C] border border-[#FECACA] bg-white rounded-xl hover:bg-[#FEF2F2] cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => {
                  const prop = selectedProperty;
                  setSelectedPropertyId(null);
                  openEditModal(prop);
                }}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] cursor-pointer"
              >
                Edit property
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Organized 5-Section Add / Edit Property Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={editingProperty ? 'Edit property' : 'Add property'}
        >
          <form
            onSubmit={handleSaveForm}
            className="w-full max-w-2xl max-h-[92dvh] flex flex-col bg-white/95 backdrop-blur-xl border border-white/80 rounded-2xl shadow-2xl overflow-hidden animate-panel-in"
          >
            <div className="px-6 py-4 border-b border-[#ECEEF2] flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#111318]">
                  {editingProperty ? 'Edit property' : 'Add property'}
                </h2>
                <p className="text-xs text-[#6E7785]">
                  Complete the details below and upload up to 10 photos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close form"
                className="p-2 text-[#6E7785] hover:text-[#111318] rounded-xl hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {formErrors.length > 0 && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 text-xs text-[#B91C1C] space-y-1"
                >
                  {formErrors.map((err) => (
                    <p key={err}>{err}</p>
                  ))}
                </div>
              )}

              {/* 1. PROPERTY INFORMATION */}
              <fieldset className="space-y-3">
                <legend className="text-[11px] font-semibold tracking-wider uppercase text-[#6E7785] border-b border-[#ECEEF2] pb-2 w-full">
                  Property Information
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="sm:col-span-2">
                    <label htmlFor="prop-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Property name *
                    </label>
                    <input
                      id="prop-name"
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder="e.g. 25 Lake Road"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="prop-address" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Address *
                    </label>
                    <input
                      id="prop-address"
                      type="text"
                      value={draft.address}
                      onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                      placeholder="25 Lake Road, Austin, TX"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-code" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Property code
                    </label>
                    <input
                      id="prop-code"
                      type="text"
                      value={draft.code}
                      onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                      placeholder="107"
                      className="w-full h-10 px-3 text-sm font-mono border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-type" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Property type
                    </label>
                    <select
                      id="prop-type"
                      value={draft.propertyType}
                      onChange={(e) =>
                        setDraft({ ...draft, propertyType: e.target.value as PropertyType })
                      }
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    >
                      {PROPERTY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="prop-desc" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Description
                    </label>
                    <textarea
                      id="prop-desc"
                      rows={3}
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      placeholder="Architectural highlights, square footage, neighborhood, or terms..."
                      className="w-full p-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                </div>
              </fieldset>

              {/* 2. FINANCIAL INFORMATION */}
              <fieldset className="space-y-3">
                <legend className="text-[11px] font-semibold tracking-wider uppercase text-[#6E7785] border-b border-[#ECEEF2] pb-2 w-full">
                  Financial Information
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label htmlFor="prop-price" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Price ({currency}) *
                    </label>
                    <input
                      id="prop-price"
                      type="number"
                      min="0"
                      step="1"
                      value={draft.price}
                      onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })}
                      className="w-full h-10 px-3 text-sm font-mono border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-paid" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Paid amount ({currency})
                    </label>
                    <input
                      id="prop-paid"
                      type="number"
                      min="0"
                      step="1"
                      value={draft.paidAmount}
                      onChange={(e) => setDraft({ ...draft, paidAmount: Number(e.target.value) })}
                      className="w-full h-10 px-3 text-sm font-mono border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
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
                <legend className="text-[11px] font-semibold tracking-wider uppercase text-[#6E7785] border-b border-[#ECEEF2] pb-2 w-full">
                  Property Status
                </legend>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {PROPERTY_STATUSES.map((status) => {
                    const active = draft.status === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setDraft({ ...draft, status })}
                        className={`h-10 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#111318] text-white border-[#111318]'
                            : 'bg-white text-[#4E5663] border-[#D5DAE2] hover:border-[#111318]'
                        }`}
                      >
                        {status}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 4. MEDIA (up to 10 photos) */}
              <fieldset className="space-y-3">
                <legend className="text-[11px] font-semibold tracking-wider uppercase text-[#6E7785] border-b border-[#ECEEF2] pb-2 w-full">
                  Media
                </legend>
                <div className="pt-1">
                  <PropertyImageUploader
                    images={draftImages}
                    onChange={setDraftImages}
                    storageMode={workspaceMode}
                  />
                </div>
              </fieldset>

              {/* 5. CONTACT (Buyer / Client & Seller) */}
              <fieldset className="space-y-3">
                <legend className="text-[11px] font-semibold tracking-wider uppercase text-[#6E7785] border-b border-[#ECEEF2] pb-2 w-full">
                  Contact
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label htmlFor="prop-client-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Buyer / client name
                    </label>
                    <input
                      id="prop-client-name"
                      type="text"
                      value={draft.clientName}
                      onChange={(e) => setDraft({ ...draft, clientName: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-client-phone" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Buyer / client phone
                    </label>
                    <input
                      id="prop-client-phone"
                      type="tel"
                      value={draft.clientPhone}
                      onChange={(e) => setDraft({ ...draft, clientPhone: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm font-mono border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="prop-client-email" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Buyer / client email
                    </label>
                    <input
                      id="prop-client-email"
                      type="email"
                      value={draft.clientEmail}
                      onChange={(e) => setDraft({ ...draft, clientEmail: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-seller-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Seller / owner name
                    </label>
                    <input
                      id="prop-seller-name"
                      type="text"
                      value={draft.sellerName ?? ''}
                      onChange={(e) => setDraft({ ...draft, sellerName: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prop-seller-phone" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Seller phone
                    </label>
                    <input
                      id="prop-seller-phone"
                      type="tel"
                      value={draft.sellerPhone ?? ''}
                      onChange={(e) => setDraft({ ...draft, sellerPhone: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm font-mono border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="prop-seller-email" className="block text-xs font-medium text-[#4E5663] mb-1">
                      Seller email
                    </label>
                    <input
                      id="prop-seller-email"
                      type="email"
                      value={draft.sellerEmail ?? ''}
                      onChange={(e) => setDraft({ ...draft, sellerEmail: e.target.value })}
                      placeholder="Optional"
                      className="w-full h-10 px-3 text-sm border border-[#D5DAE2] bg-white rounded-xl focus:outline-none focus:border-[#111318]"
                    />
                  </div>
                </div>
              </fieldset>
            </div>

            <div className="px-6 py-4 border-t border-[#ECEEF2] bg-white/80 backdrop-blur-md flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#D5DAE2] text-[#111318] bg-white rounded-xl hover:bg-[#F8F9FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : editingProperty ? 'Save changes' : 'Create property'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete property"
        >
          <div className="w-full max-w-sm bg-white/95 backdrop-blur-xl border border-white/80 rounded-2xl p-6 space-y-4 shadow-2xl animate-panel-in">
            <h2 className="font-display text-base font-semibold text-[#111318]">
              Delete property?
            </h2>
            <p className="text-sm text-[#4E5663]">
              Are you sure you want to permanently remove{' '}
              <span className="font-medium text-[#111318]">{deleteTarget.name}</span> (#{deleteTarget.code})
              and its uploaded photos from your portfolio?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-[#D5DAE2] text-[#111318] rounded-xl hover:bg-[#F8F9FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-medium bg-[#B91C1C] text-white rounded-xl hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete property'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
