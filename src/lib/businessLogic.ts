import type {
  BusinessInsight,
  CurrencyCode,
  MonthlyTimelinePoint,
  PaymentStatus,
  PortfolioStats,
  Property,
  PropertyDraft,
  PropertyStatus,
  PropertyType,
} from '../types/domain';

export const PROPERTY_TYPES: PropertyType[] = [
  'House',
  'Villa',
  'Apartment',
  'Duplex',
  'Penthouse',
  'Commercial',
  'Land',
];

export const PROPERTY_STATUSES: PropertyStatus[] = ['Available', 'Reserved', 'Sold'];
export const PAYMENT_STATUSES: PaymentStatus[] = ['Unpaid', 'Partial', 'Fully Paid'];

export function getMonthKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthKey;
  }
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short' });
}

export function getRecentMonthKeys(count = 6, anchor: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    keys.push(getMonthKey(d));
  }
  return keys;
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(safe);
  }
  return formatCurrency(safe, currency);
}

export function formatRelativeDate(iso: string): string {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return 'Just now';
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const diffDays = Math.floor(diffSec / 86400);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function derivePaymentStatus(price: number, paidAmount: number): PaymentStatus {
  if (paidAmount <= 0) return 'Unpaid';
  if (price > 0 && paidAmount >= price) return 'Fully Paid';
  return 'Partial';
}

export function validateStatusTransition(
  fromStatus: PropertyStatus,
  toStatus: PropertyStatus
): { ok: boolean; error?: string } {
  if (fromStatus === toStatus) return { ok: true };
  if (fromStatus === 'Sold') {
    return {
      ok: false,
      error: 'This property is already marked as Sold and cannot be re-sold or reverted automatically.',
    };
  }
  return { ok: true };
}

export function validatePaymentAmount(params: {
  amount: number;
  price: number;
  alreadyPaid: number;
  allowZero?: boolean;
}): { ok: boolean; error?: string } {
  const { amount, price, alreadyPaid, allowZero = false } = params;
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, error: 'Payment amount must be a valid non-negative number.' };
  }
  if (!allowZero && amount <= 0) {
    return { ok: false, error: 'Payment amount must be greater than zero.' };
  }
  if (!Number.isFinite(price) || price < 0) {
    return { ok: false, error: 'Property price must be a valid non-negative number.' };
  }
  if (!Number.isFinite(alreadyPaid) || alreadyPaid < 0) {
    return { ok: false, error: 'Recorded paid amount must be a valid non-negative number.' };
  }
  if (price > 0 && alreadyPaid + amount > price + 0.01) {
    return {
      ok: false,
      error: `Payment exceeds remaining balance (${Math.max(0, price - alreadyPaid).toFixed(2)}).`,
    };
  }
  return { ok: true };
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function calculatePortfolioStats(
  properties: Property[],
  currentMonthKey: string = getMonthKey()
): PortfolioStats {
  const recentMonths = getRecentMonthKeys(6);
  const monthBuckets = new Map<string, { revenue: number; count: number }>();
  for (const key of recentMonths) {
    monthBuckets.set(key, { revenue: 0, count: 0 });
  }

  let availableProperties = 0;
  let reservedProperties = 0;
  let soldProperties = 0;
  let totalPortfolioValue = 0;
  let activeInventoryValue = 0;
  let soldVolumeValue = 0;
  let collectedPayments = 0;
  let monthlyRevenue = 0;
  let soldThisMonthCount = 0;

  const statusTotals = new Map<PropertyStatus, { count: number; value: number }>([
    ['Available', { count: 0, value: 0 }],
    ['Reserved', { count: 0, value: 0 }],
    ['Sold', { count: 0, value: 0 }],
  ]);

  const typeTotals = new Map<string, { count: number; value: number }>();

  for (const prop of properties) {
    const price = Math.max(0, Number.isFinite(prop.price) ? prop.price : 0);
    const paid = Math.max(0, Number.isFinite(prop.paidAmount) ? prop.paidAmount : 0);

    totalPortfolioValue += price;
    collectedPayments += paid;

    const statusEntry = statusTotals.get(prop.status);
    if (statusEntry) {
      statusEntry.count += 1;
      statusEntry.value += price;
    }

    const typeEntry = typeTotals.get(prop.propertyType) ?? { count: 0, value: 0 };
    typeEntry.count += 1;
    typeEntry.value += price;
    typeTotals.set(prop.propertyType, typeEntry);

    if (prop.status === 'Available') {
      availableProperties += 1;
      activeInventoryValue += price;
    } else if (prop.status === 'Reserved') {
      reservedProperties += 1;
      activeInventoryValue += price;
    } else if (prop.status === 'Sold') {
      soldProperties += 1;
      soldVolumeValue += price;
      const saleMonth = prop.soldMonth || currentMonthKey;
      // Revenue strictly reflects actual collected payments — never fabricate unpaid contract price as revenue
      if (saleMonth === currentMonthKey) {
        soldThisMonthCount += 1;
        monthlyRevenue += paid;
      }
      const bucket = monthBuckets.get(saleMonth);
      if (bucket) {
        bucket.revenue += paid;
        bucket.count += 1;
      }
    } else {
      activeInventoryValue += price;
    }

    // Include partial deposits received this month on reserved properties
    if (prop.status !== 'Sold' && paid > 0) {
      const updatedMonth = prop.updatedAt ? prop.updatedAt.slice(0, 7) : currentMonthKey;
      if (updatedMonth === currentMonthKey) {
        monthlyRevenue += paid;
      }
      const bucket = monthBuckets.get(updatedMonth);
      if (bucket) {
        bucket.revenue += paid;
      }
    }
  }

  const outstandingReceivables = properties.reduce((acc, prop) => {
    if (prop.status === 'Sold' || prop.status === 'Reserved') {
      return acc + Math.max(0, prop.price - prop.paidAmount);
    }
    return acc;
  }, 0);

  return {
    totalProperties: properties.length,
    availableProperties,
    reservedProperties,
    soldProperties,
    totalPortfolioValue,
    activeInventoryValue,
    soldVolumeValue,
    collectedPayments,
    monthlyRevenue,
    outstandingReceivables,
    soldThisMonthCount,
    statusBreakdown: PROPERTY_STATUSES.map((status) => ({
      name: status,
      count: statusTotals.get(status)?.count ?? 0,
      value: statusTotals.get(status)?.value ?? 0,
    })),
    revenueByMonth: recentMonths.map((month) => ({
      month,
      label: formatMonthLabel(month),
      revenue: monthBuckets.get(month)?.revenue ?? 0,
      count: monthBuckets.get(month)?.count ?? 0,
    })),
    typeBreakdown: Array.from(typeTotals.entries())
      .map(([name, data]) => ({ name, count: data.count, value: data.value }))
      .sort((a, b) => b.value - a.value),
  };
}

export function calculatePortfolioTimeline(
  properties: Property[],
  monthsCount: 3 | 6 | 12 = 6,
  anchor: Date = new Date(),
  currentMonthKey: string = getMonthKey(anchor)
): MonthlyTimelinePoint[] {
  const monthKeys = getRecentMonthKeys(monthsCount, anchor);
  const revenueBuckets = new Map<string, { revenue: number; soldCount: number }>();
  for (const key of monthKeys) {
    revenueBuckets.set(key, { revenue: 0, soldCount: 0 });
  }

  for (const prop of properties) {
    const price = Math.max(0, Number.isFinite(prop.price) ? prop.price : 0);
    const paid = Math.max(0, Number.isFinite(prop.paidAmount) ? prop.paidAmount : 0);

    if (prop.status === 'Sold') {
      const saleMonth = prop.soldMonth || currentMonthKey;
      const bucket = revenueBuckets.get(saleMonth);
      if (bucket) {
        // Strictly track actual collected payments on sold properties
        bucket.revenue += paid;
        bucket.soldCount += 1;
      }
    } else if (paid > 0) {
      const depositMonth = prop.updatedAt ? prop.updatedAt.slice(0, 7) : currentMonthKey;
      const bucket = revenueBuckets.get(depositMonth);
      if (bucket) {
        bucket.revenue += paid;
      }
    }
  }

  let cumulativeRevenue = 0;
  return monthKeys.map((monthKey) => {
    const bucket = revenueBuckets.get(monthKey) ?? { revenue: 0, soldCount: 0 };
    cumulativeRevenue += bucket.revenue;

    let portfolioValue = 0;
    let propertyCount = 0;
    for (const prop of properties) {
      const createdMonth = prop.createdAt ? prop.createdAt.slice(0, 7) : currentMonthKey;
      if (createdMonth <= monthKey) {
        portfolioValue += Math.max(0, Number.isFinite(prop.price) ? prop.price : 0);
        propertyCount += 1;
      }
    }

    const baseLabel = formatMonthLabel(monthKey);
    const yearShort = monthKey.slice(2, 4);
    const label = monthsCount === 12 ? `${baseLabel} '${yearShort}` : baseLabel;

    return {
      month: monthKey,
      label,
      revenue: bucket.revenue,
      cumulativeRevenue,
      portfolioValue,
      propertyCount,
      soldCount: bucket.soldCount,
    };
  });
}

export function generateBusinessInsights(
  properties: Property[],
  stats: PortfolioStats,
  currency: CurrencyCode = 'USD'
): BusinessInsight[] {
  if (properties.length === 0) {
    return [
      {
        id: 'empty-portfolio',
        headline: 'Your portfolio is ready for its first listing.',
        detail:
          'Add a property manually in Portfolio or tell the AI assistant: "Add a new property at 25 Lake Road for $200,000."',
        tone: 'neutral',
      },
    ];
  }

  const insights: BusinessInsight[] = [];

  const activeCount = stats.availableProperties + stats.reservedProperties;
  const soldSummary =
    stats.soldThisMonthCount === 0
      ? 'No sales closed yet this month.'
      : stats.soldThisMonthCount === 1
        ? '1 property was sold this month.'
        : `${stats.soldThisMonthCount} properties were sold this month.`;

  insights.push({
    id: 'inventory-summary',
    headline: `You currently have ${activeCount} active ${activeCount === 1 ? 'listing' : 'listings'}. ${soldSummary}`,
    detail: `${stats.availableProperties} available and ${stats.reservedProperties} reserved, representing ${formatCurrency(stats.activeInventoryValue, currency)} in active inventory.`,
    tone: stats.soldThisMonthCount > 0 ? 'positive' : 'neutral',
  });

  if (stats.outstandingReceivables > 0) {
    const unpaidProps = properties.filter(
      (p) => (p.status === 'Sold' || p.status === 'Reserved') && p.price > p.paidAmount
    );
    insights.push({
      id: 'receivables-alert',
      headline: `${formatCurrency(stats.outstandingReceivables, currency)} remains open across ${unpaidProps.length} committed ${unpaidProps.length === 1 ? 'property' : 'properties'}.`,
      detail: `Example: update a balance in chat by saying "John paid $50,000 for ${unpaidProps[0]?.name ?? 'Oak Street'}."`,
      tone: 'attention',
    });
  } else if (stats.soldProperties > 0) {
    insights.push({
      id: 'collections-clear',
      headline: 'All sold and reserved properties are settled in full.',
      detail: `Total collected payments stand at ${formatCurrency(stats.collectedPayments, currency)} with zero overdue balances.`,
      tone: 'positive',
    });
  }

  const highestAvailable = [...properties]
    .filter((p) => p.status === 'Available')
    .sort((a, b) => b.price - a.price)[0];

  if (highestAvailable) {
    insights.push({
      id: 'top-listing',
      headline: `${highestAvailable.name} is your highest-value available listing at ${formatCurrency(highestAvailable.price, currency)}.`,
      detail: `${highestAvailable.propertyType} located at ${highestAvailable.address}.`,
      tone: 'neutral',
    });
  }

  return insights;
}

export type SortField = 'updatedAt' | 'priceDesc' | 'priceAsc' | 'nameAsc';

export function filterAndSortProperties(
  properties: Property[],
  options: {
    search: string;
    status: PropertyStatus | 'All';
    propertyType: PropertyType | 'All';
    sort: SortField;
  }
): Property[] {
  const query = options.search.trim().toLowerCase();

  const filtered = properties.filter((prop) => {
    if (options.status !== 'All' && prop.status !== options.status) return false;
    if (options.propertyType !== 'All' && prop.propertyType !== options.propertyType) return false;
    if (!query) return true;
    const haystack = [
      prop.name,
      prop.code,
      prop.address,
      prop.clientName,
      prop.clientEmail,
      prop.propertyType,
      prop.status,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  return [...filtered].sort((a, b) => {
    switch (options.sort) {
      case 'priceDesc':
        return b.price - a.price;
      case 'priceAsc':
        return a.price - b.price;
      case 'nameAsc':
        return a.name.localeCompare(b.name);
      case 'updatedAt':
      default:
        return Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '');
    }
  });
}

export function validatePropertyDraft(draft: PropertyDraft): string[] {
  const errors: string[] = [];
  if (!draft.name.trim()) {
    errors.push('Property name is required.');
  } else if (draft.name.trim().length > 120) {
    errors.push('Property name must be 120 characters or fewer.');
  }

  if (!draft.address.trim()) {
    errors.push('Property address is required.');
  } else if (draft.address.trim().length > 240) {
    errors.push('Address must be 240 characters or fewer.');
  }

  if (!Number.isFinite(draft.price) || draft.price < 0) {
    errors.push('Price must be a valid non-negative number.');
  }

  if (!Number.isFinite(draft.paidAmount) || draft.paidAmount < 0) {
    errors.push('Paid amount must be a valid non-negative number.');
  }

  if (draft.description.length > 1500) {
    errors.push('Description must be 1,500 characters or fewer.');
  }

  if (draft.clientName.length > 120) {
    errors.push('Client name must be 120 characters or fewer.');
  }

  if (draft.clientEmail.length > 160) {
    errors.push('Client email must be 160 characters or fewer.');
  }

  if (draft.imageUrl && !isSafeImageUrl(draft.imageUrl)) {
    errors.push('Image URL must start with https://, http://, or a valid app asset path.');
  }

  return errors;
}
