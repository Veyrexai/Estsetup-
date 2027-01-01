import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calculatePortfolioStats,
  formatCurrency,
  getMonthKey,
} from './businessLogic';
import { calculateBillingSummary } from './pricing';
import type {
  CurrencyCode,
  FinancialTransaction,
  Lead,
  Organization,
  Property,
  UsageMetric,
} from '../types/domain';

export type StatementPeriod = 'all' | 'this_month' | 'last_30_days';

export interface FinancialStatementSummary {
  period: StatementPeriod;
  periodLabel: string;
  totalProperties: number;
  availableCount: number;
  reservedCount: number;
  soldCount: number;
  totalValuation: number;
  activeInventoryValue: number;
  soldVolumeValue: number;
  collectedPayments: number;
  outstandingReceivables: number;
  monthlyRevenue: number;
  completedSalesVolume: number;
  depositsCollected: number;
  installmentsCollected: number;
  commissionsTotal: number;
  refundsTotal: number;
  pendingVolume: number;
  netSettledInflow: number;
  filteredTransactions: FinancialTransaction[];
  propertyRows: Array<{
    id: string;
    code: string;
    name: string;
    propertyType: string;
    status: string;
    price: number;
    paidAmount: number;
    balanceDue: number;
    paymentStatus: string;
    clientName: string;
    sellerName: string;
    soldMonth: string;
  }>;
}

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let text = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Prevent CSV formula injection while preserving plain negative numbers
  if (/^[=+\-@\t]/.test(text) && !/^-\d+(\.\d+)?$/.test(text.trim())) {
    text = `'${text}`;
  }
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildCsvDocument(rows: Array<Array<unknown>>): string {
  const lines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function slugifyFilename(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'estsetup-report';
}

export function formatStatementPeriodLabel(period: StatementPeriod, anchorDate: Date = new Date()): string {
  if (period === 'this_month') {
    return `Current Month (${getMonthKey(anchorDate)})`;
  }
  if (period === 'last_30_days') {
    return 'Last 30 Days';
  }
  return 'All Time';
}

export function filterTransactionsByPeriod(
  transactions: FinancialTransaction[],
  period: StatementPeriod,
  anchorDate: Date = new Date()
): FinancialTransaction[] {
  const sorted = [...transactions].sort(
    (a, b) => Date.parse(b.occurredAt || b.createdAt || '') - Date.parse(a.occurredAt || a.createdAt || '')
  );

  if (period === 'all') return sorted;

  const monthKey = getMonthKey(anchorDate);
  const thirtyDaysAgoMs = anchorDate.getTime() - 30 * 86_400_000;

  return sorted.filter((tx) => {
    const iso = tx.occurredAt || tx.createdAt || '';
    if (period === 'this_month') {
      return iso.slice(0, 7) === monthKey;
    }
    const ts = Date.parse(iso);
    return Number.isFinite(ts) && ts >= thirtyDaysAgoMs;
  });
}

export function computeFinancialStatementData(params: {
  properties: Property[];
  transactions: FinancialTransaction[];
  period?: StatementPeriod;
  anchorDate?: Date;
}): FinancialStatementSummary {
  const period = params.period ?? 'all';
  const anchorDate = params.anchorDate ?? new Date();
  const currentMonthKey = getMonthKey(anchorDate);
  const stats = calculatePortfolioStats(params.properties, currentMonthKey);
  const filteredTransactions = filterTransactionsByPeriod(params.transactions, period, anchorDate);

  let completedSalesVolume = 0;
  let depositsCollected = 0;
  let installmentsCollected = 0;
  let commissionsTotal = 0;
  let refundsTotal = 0;
  let pendingVolume = 0;

  for (const tx of filteredTransactions) {
    const amount = Math.max(0, Number.isFinite(tx.amount) ? tx.amount : 0);
    if (tx.status === 'Cancelled') continue;
    if (tx.status === 'Pending') {
      pendingVolume += amount;
      continue;
    }
    switch (tx.type) {
      case 'Sale':
        completedSalesVolume += amount;
        break;
      case 'Reservation Deposit':
        depositsCollected += amount;
        break;
      case 'Installment Payment':
        installmentsCollected += amount;
        break;
      case 'Commission':
        commissionsTotal += amount;
        break;
      case 'Refund':
        refundsTotal += amount;
        break;
    }
  }

  const netSettledInflow =
    completedSalesVolume + depositsCollected + installmentsCollected - refundsTotal;

  const propertyRows = params.properties.map((p) => {
    const price = Math.max(0, Number.isFinite(p.price) ? p.price : 0);
    const paidAmount = Math.max(0, Number.isFinite(p.paidAmount) ? p.paidAmount : 0);
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      propertyType: p.propertyType,
      status: p.status,
      price,
      paidAmount,
      balanceDue: Math.max(0, price - paidAmount),
      paymentStatus: p.paymentStatus,
      clientName: p.clientName,
      sellerName: p.sellerName ?? '',
      soldMonth: p.soldMonth,
    };
  });

  return {
    period,
    periodLabel: formatStatementPeriodLabel(period, anchorDate),
    totalProperties: stats.totalProperties,
    availableCount: stats.availableProperties,
    reservedCount: stats.reservedProperties,
    soldCount: stats.soldProperties,
    totalValuation: stats.totalPortfolioValue,
    activeInventoryValue: stats.activeInventoryValue,
    soldVolumeValue: stats.soldVolumeValue,
    collectedPayments: stats.collectedPayments,
    outstandingReceivables: stats.outstandingReceivables,
    monthlyRevenue: stats.monthlyRevenue,
    completedSalesVolume,
    depositsCollected,
    installmentsCollected,
    commissionsTotal,
    refundsTotal,
    pendingVolume,
    netSettledInflow,
    filteredTransactions,
    propertyRows,
  };
}

function formatDateCell(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso || '-';
  return new Date(ts).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatPlainNumber(amount: number): string {
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
}

export function buildPropertyListingsCsv(params: {
  organization: Organization;
  properties: Property[];
  filterSummary?: string;
  generatedAt?: string;
}): string {
  const generatedAt = params.generatedAt ?? new Date().toISOString();
  const stats = calculatePortfolioStats(params.properties);
  const totalOutstanding = params.properties.reduce(
    (sum, p) => sum + Math.max(0, p.price - p.paidAmount),
    0
  );

  const rows: Array<Array<unknown>> = [
    ['ESTSETUP — Property Listings Report'],
    ['Organization', params.organization.businessName],
    ['Owner', params.organization.ownerName],
    ['Currency', params.organization.currency],
    ['Scope / Filter', params.filterSummary || 'All properties'],
    ['Generated At', generatedAt],
    [
      'Summary',
      `${stats.totalProperties} listings (${stats.availableProperties} Available, ${stats.reservedProperties} Reserved, ${stats.soldProperties} Sold)`,
    ],
    ['Total Portfolio Valuation', formatCurrency(stats.totalPortfolioValue, params.organization.currency)],
    ['Collected Payments', formatCurrency(stats.collectedPayments, params.organization.currency)],
    ['Total Remaining Balance', formatCurrency(totalOutstanding, params.organization.currency)],
    [],
    [
      'Code',
      'Property Name',
      'Property Type',
      'Address',
      'Status',
      `Listing Price (${params.organization.currency})`,
      `Paid Amount (${params.organization.currency})`,
      `Balance Due (${params.organization.currency})`,
      'Payment Status',
      'Buyer / Client Name',
      'Buyer / Client Email',
      'Buyer / Client Phone',
      'Seller / Owner Name',
      'Seller Email',
      'Seller Phone',
      'Photos',
      'Sold Month',
      'Updated At',
      'Description',
    ],
  ];

  for (const prop of params.properties) {
    const balanceDue = Math.max(0, prop.price - prop.paidAmount);
    const photoCount = prop.imageCount ?? (prop.imageUrl ? 1 : 0);
    rows.push([
      prop.code || '',
      prop.name,
      prop.propertyType,
      prop.address,
      prop.status,
      formatPlainNumber(prop.price),
      formatPlainNumber(prop.paidAmount),
      formatPlainNumber(balanceDue),
      prop.paymentStatus,
      prop.clientName,
      prop.clientEmail,
      prop.clientPhone,
      prop.sellerName ?? '',
      prop.sellerEmail ?? '',
      prop.sellerPhone ?? '',
      photoCount,
      prop.soldMonth || '',
      prop.updatedAt,
      prop.description,
    ]);
  }

  return buildCsvDocument(rows);
}

export function buildFinancialStatementCsv(params: {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  usage?: UsageMetric;
  period?: StatementPeriod;
  generatedAt?: string;
  anchorDate?: Date;
}): string {
  const generatedAt = params.generatedAt ?? new Date().toISOString();
  const anchorDate = params.anchorDate ?? new Date();
  const currency = params.organization.currency;
  const statement = computeFinancialStatementData({
    properties: params.properties,
    transactions: params.transactions,
    period: params.period,
    anchorDate,
  });
  const billing = params.usage ? calculateBillingSummary(params.organization, params.usage) : null;

  const rows: Array<Array<unknown>> = [
    ['ESTSETUP — Financial Statement Report'],
    ['Organization', params.organization.businessName],
    ['Owner', params.organization.ownerName],
    ['Contact Email', params.organization.contactEmail],
    ['Contact Phone', params.organization.contactPhone],
    ['Reporting Currency', currency],
    ['Statement Period', statement.periodLabel],
    ['Generated At', generatedAt],
    [],
    ['EXECUTIVE FINANCIAL SUMMARY', 'Amount / Value'],
    ['Total Properties', statement.totalProperties],
    ['Available / Reserved / Sold', `${statement.availableCount} / ${statement.reservedCount} / ${statement.soldCount}`],
    ['Total Portfolio Valuation', formatCurrency(statement.totalValuation, currency)],
    ['Active Inventory Value', formatCurrency(statement.activeInventoryValue, currency)],
    ['Closed Sales Valuation', formatCurrency(statement.soldVolumeValue, currency)],
    ['Collected Payments (Portfolio)', formatCurrency(statement.collectedPayments, currency)],
    ['Outstanding Receivables (Committed)', formatCurrency(statement.outstandingReceivables, currency)],
    ['Current Month Recognized Revenue', formatCurrency(statement.monthlyRevenue, currency)],
    ['Period Completed Sales Ledger', formatCurrency(statement.completedSalesVolume, currency)],
    ['Period Reservation Deposits', formatCurrency(statement.depositsCollected, currency)],
    ['Period Installment Payments', formatCurrency(statement.installmentsCollected, currency)],
    ['Period Commissions Recorded', formatCurrency(statement.commissionsTotal, currency)],
    ['Period Refunds Issued', formatCurrency(statement.refundsTotal, currency)],
    ['Period Pending Transactions', formatCurrency(statement.pendingVolume, currency)],
    ['Period Net Settled Inflow', formatCurrency(statement.netSettledInflow, currency)],
  ];

  if (billing) {
    rows.push(
      ['Subscription Plan', params.organization.planName],
      ['Projected Monthly SaaS Total (USD)', formatCurrency(billing.projectedMonthlyTotal, 'USD')],
      ['AI Messages Used / Included', `${billing.messagesUsed} / ${billing.includedMessages}`]
    );
  }

  rows.push(
    [],
    ['PROPERTY REVENUE & BALANCE BREAKDOWN'],
    [
      'Code',
      'Property Name',
      'Type',
      'Status',
      `Listing Price (${currency})`,
      `Collected (${currency})`,
      `Balance Due (${currency})`,
      'Payment Status',
      'Buyer / Client',
      'Seller / Owner',
      'Sold Month',
    ]
  );

  for (const row of statement.propertyRows) {
    rows.push([
      row.code,
      row.name,
      row.propertyType,
      row.status,
      formatPlainNumber(row.price),
      formatPlainNumber(row.paidAmount),
      formatPlainNumber(row.balanceDue),
      row.paymentStatus,
      row.clientName,
      row.sellerName,
      row.soldMonth,
    ]);
  }

  rows.push(
    [],
    ['TRANSACTION LEDGER'],
    [
      'Date',
      'Reference Code',
      'Property',
      'Type',
      'Status',
      'Party',
      'Payment Method',
      `Amount (${currency})`,
      'Notes',
    ]
  );

  for (const tx of statement.filteredTransactions) {
    rows.push([
      formatDateCell(tx.occurredAt || tx.createdAt),
      tx.referenceCode,
      tx.propertyName,
      tx.type,
      tx.status,
      tx.partyName,
      tx.paymentMethod,
      formatPlainNumber(tx.amount),
      tx.notes,
    ]);
  }

  return buildCsvDocument(rows);
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return internal.lastAutoTable?.finalY ?? fallbackY;
}

function addPageFooters(doc: jsPDF, footerLeft: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(228, 231, 235);
    doc.setLineWidth(0.6);
    doc.line(36, pageHeight - 34, pageWidth - 36, pageHeight - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 119, 133);
    doc.text(footerLeft, 36, pageHeight - 20);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 36, pageHeight - 20, { align: 'right' });
  }
}

function drawPdfHeader(
  doc: jsPDF,
  params: {
    title: string;
    subtitle: string;
    organization: Organization;
    generatedLabel: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(17, 19, 24);
  doc.rect(0, 0, pageWidth, 82, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text('ESTSETUP', 36, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text(params.title, 36, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(209, 213, 219);
  doc.text(params.subtitle, 36, 65);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(params.organization.businessName, pageWidth - 36, 36, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(209, 213, 219);
  doc.text(
    `${params.organization.ownerName} · ${params.organization.currency} · ${params.generatedLabel}`,
    pageWidth - 36,
    52,
    { align: 'right' }
  );
  if (params.organization.contactEmail) {
    doc.text(params.organization.contactEmail, pageWidth - 36, 66, { align: 'right' });
  }

  return 100;
}

function drawKpiStrip(
  doc: jsPDF,
  startY: number,
  cards: Array<{ label: string; value: string; hint: string }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;
  const gap = 10;
  const cardWidth = (pageWidth - margin * 2 - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 56;

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 6, 6, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label.toUpperCase(), x + 10, startY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(17, 19, 24);
    doc.text(card.value, x + 10, startY + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 119, 133);
    doc.text(card.hint, x + 10, startY + 48);
  });

  return startY + cardHeight + 18;
}

export function buildPropertyListingsPdfDoc(params: {
  organization: Organization;
  properties: Property[];
  filterSummary?: string;
  generatedAt?: string;
}): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const currency: CurrencyCode = params.organization.currency;
  const generatedLabel = formatDateCell(params.generatedAt ?? new Date().toISOString());
  const stats = calculatePortfolioStats(params.properties);
  const outstandingTotal = params.properties.reduce(
    (sum, p) => sum + Math.max(0, p.price - p.paidAmount),
    0
  );

  let y = drawPdfHeader(doc, {
    title: 'Property Listings Report',
    subtitle: `Scope: ${params.filterSummary || 'All portfolio properties'}`,
    organization: params.organization,
    generatedLabel,
  });

  y = drawKpiStrip(doc, y, [
    {
      label: 'Total Listings',
      value: String(stats.totalProperties),
      hint: `${stats.availableProperties} Avail · ${stats.reservedProperties} Res · ${stats.soldProperties} Sold`,
    },
    {
      label: 'Portfolio Valuation',
      value: formatCurrency(stats.totalPortfolioValue, currency),
      hint: `Active inventory: ${formatCurrency(stats.activeInventoryValue, currency)}`,
    },
    {
      label: 'Collected Payments',
      value: formatCurrency(stats.collectedPayments, currency),
      hint: `Closed sales: ${formatCurrency(stats.soldVolumeValue, currency)}`,
    },
    {
      label: 'Balance Remaining',
      value: formatCurrency(outstandingTotal, currency),
      hint: `Monthly rev: ${formatCurrency(stats.monthlyRevenue, currency)}`,
    },
  ]);

  const bodyRows =
    params.properties.length > 0
      ? params.properties.map((p) => [
          p.code ? `#${p.code}` : '-',
          `${p.name}\n${p.propertyType}`,
          p.address,
          p.status,
          formatCurrency(p.price, currency),
          formatCurrency(p.paidAmount, currency),
          formatCurrency(Math.max(0, p.price - p.paidAmount), currency),
          p.paymentStatus,
          [
            p.clientName ? `Buyer: ${p.clientName}` : '',
            p.sellerName ? `Seller: ${p.sellerName}` : '',
          ]
            .filter(Boolean)
            .join('\n') || '-',
          String(p.imageCount ?? (p.imageUrl ? 1 : 0)),
        ])
      : [['-', 'No properties match the selected export scope.', '-', '-', '-', '-', '-', '-', '-', '0']];

  autoTable(doc, {
    startY: y,
    margin: { left: 36, right: 36, bottom: 48 },
    head: [
      [
        'Code',
        'Property',
        'Address',
        'Status',
        'Price',
        'Paid',
        'Balance',
        'Payment',
        'Client / Seller',
        'Photos',
      ],
    ],
    body: bodyRows,
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.4,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [17, 19, 24],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      1: { fontStyle: 'bold' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      9: { halign: 'center' },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 3) {
        const val = String(data.cell.raw ?? '');
        if (val === 'Sold') data.cell.styles.textColor = [15, 118, 110];
        else if (val === 'Reserved') data.cell.styles.textColor = [180, 83, 9];
      }
    },
  });

  addPageFooters(doc, `ESTSETUP · ${params.organization.businessName} · Property Listings`);
  return doc;
}

export function buildFinancialStatementPdfDoc(params: {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  usage?: UsageMetric;
  period?: StatementPeriod;
  generatedAt?: string;
  anchorDate?: Date;
}): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const currency: CurrencyCode = params.organization.currency;
  const anchorDate = params.anchorDate ?? new Date();
  const generatedLabel = formatDateCell(params.generatedAt ?? anchorDate.toISOString());
  const statement = computeFinancialStatementData({
    properties: params.properties,
    transactions: params.transactions,
    period: params.period,
    anchorDate,
  });
  const billing = params.usage ? calculateBillingSummary(params.organization, params.usage) : null;

  let y = drawPdfHeader(doc, {
    title: 'Financial Statement',
    subtitle: `Reporting Period: ${statement.periodLabel}`,
    organization: params.organization,
    generatedLabel,
  });

  y = drawKpiStrip(doc, y, [
    {
      label: 'Portfolio Value',
      value: formatCurrency(statement.totalValuation, currency),
      hint: `${statement.totalProperties} assets (${statement.soldCount} sold)`,
    },
    {
      label: 'Collected (All)',
      value: formatCurrency(statement.collectedPayments, currency),
      hint: `Open receivables: ${formatCurrency(statement.outstandingReceivables, currency)}`,
    },
    {
      label: 'Period Net Inflow',
      value: formatCurrency(statement.netSettledInflow, currency),
      hint: `Pending: ${formatCurrency(statement.pendingVolume, currency)}`,
    },
  ]);

  // Executive Financial Breakdown Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 19, 24);
  doc.text('Executive Summary & Cashflow', 36, y);
  y += 8;

  const summaryRows: Array<[string, string, string, string]> = [
    [
      'Active Inventory Valuation',
      formatCurrency(statement.activeInventoryValue, currency),
      'Completed Sales (Period)',
      formatCurrency(statement.completedSalesVolume, currency),
    ],
    [
      'Closed Sales Volume (All)',
      formatCurrency(statement.soldVolumeValue, currency),
      'Reservation Deposits (Period)',
      formatCurrency(statement.depositsCollected, currency),
    ],
    [
      'Current Month Revenue',
      formatCurrency(statement.monthlyRevenue, currency),
      'Installments & Commissions',
      `${formatCurrency(statement.installmentsCollected, currency)} / ${formatCurrency(statement.commissionsTotal, currency)}`,
    ],
    [
      'Outstanding Receivables',
      formatCurrency(statement.outstandingReceivables, currency),
      'Refunds & Pending (Period)',
      `${formatCurrency(statement.refundsTotal, currency)} / ${formatCurrency(statement.pendingVolume, currency)}`,
    ],
  ];

  if (billing) {
    summaryRows.push([
      `Plan: ${params.organization.planName}`,
      `${formatCurrency(billing.projectedMonthlyTotal, 'USD')} / mo`,
      'AI Allowance Utilization',
      `${billing.messagesUsed.toLocaleString()} / ${billing.includedMessages.toLocaleString()} (${billing.utilizationPercent}%)`,
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: 36, right: 36 },
    head: [['Portfolio Metric', 'Amount', 'Period Cashflow / SaaS', 'Amount']],
    body: summaryRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [17, 19, 24],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastTableY(doc, y) + 20;

  // Property Revenue & Balance Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 19, 24);
  doc.text('Property Revenue & Balance Breakdown', 36, y);
  y += 8;

  const propBody =
    statement.propertyRows.length > 0
      ? statement.propertyRows.map((r) => [
          r.code ? `#${r.code}` : '-',
          r.name,
          r.status,
          formatCurrency(r.price, currency),
          formatCurrency(r.paidAmount, currency),
          formatCurrency(r.balanceDue, currency),
          r.paymentStatus,
        ])
      : [['-', 'No properties recorded.', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: y,
    margin: { left: 36, right: 36 },
    head: [['Code', 'Property', 'Status', 'Price', 'Collected', 'Balance Due', 'Payment']],
    body: propBody,
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.35,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [17, 19, 24],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      1: { fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  y = getLastTableY(doc, y) + 22;

  // Transaction Ledger
  if (y > doc.internal.pageSize.getHeight() - 120) {
    doc.addPage();
    y = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 19, 24);
  doc.text(`Transaction Ledger (${statement.filteredTransactions.length})`, 36, y);
  y += 8;

  const txBody =
    statement.filteredTransactions.length > 0
      ? statement.filteredTransactions.map((tx) => [
          formatDateCell(tx.occurredAt || tx.createdAt),
          tx.referenceCode || '-',
          tx.propertyName || '-',
          tx.type,
          tx.partyName || '-',
          tx.paymentMethod,
          tx.status,
          formatCurrency(tx.amount, currency),
        ])
      : [['-', '-', 'No transactions recorded for this reporting period.', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: y,
    margin: { left: 36, right: 36, bottom: 48 },
    head: [['Date', 'Ref', 'Property', 'Type', 'Party', 'Method', 'Status', 'Amount']],
    body: txBody,
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.35,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      2: { fontStyle: 'bold' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
  });

  addPageFooters(
    doc,
    `ESTSETUP Financial Statement · ${params.organization.businessName} · ${statement.periodLabel}`
  );
  return doc;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPropertyListingsCsv(params: {
  organization: Organization;
  properties: Property[];
  filterSummary?: string;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `estsetup-property-listings-${slugifyFilename(params.organization.businessName)}-${dateStamp}.csv`;
  const csv = buildPropertyListingsCsv(params);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

export function downloadPropertyListingsPdf(params: {
  organization: Organization;
  properties: Property[];
  filterSummary?: string;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `estsetup-property-listings-${slugifyFilename(params.organization.businessName)}-${dateStamp}.pdf`;
  const doc = buildPropertyListingsPdfDoc(params);
  const blob = doc.output('blob');
  triggerBlobDownload(blob, filename);
  return filename;
}

export function downloadFinancialStatementCsv(params: {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  usage?: UsageMetric;
  period?: StatementPeriod;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = params.period && params.period !== 'all' ? `-${params.period}` : '';
  const filename = `estsetup-financial-statement-${slugifyFilename(params.organization.businessName)}${suffix}-${dateStamp}.csv`;
  const csv = buildFinancialStatementCsv(params);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

export function downloadFinancialStatementPdf(params: {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  usage?: UsageMetric;
  period?: StatementPeriod;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = params.period && params.period !== 'all' ? `-${params.period}` : '';
  const filename = `estsetup-financial-statement-${slugifyFilename(params.organization.businessName)}${suffix}-${dateStamp}.pdf`;
  const doc = buildFinancialStatementPdfDoc(params);
  const blob = doc.output('blob');
  triggerBlobDownload(blob, filename);
  return filename;
}

export function buildLeadsCsv(params: {
  organization: Organization;
  leads: Lead[];
  filterSummary?: string;
  generatedAt?: string;
}): string {
  const generatedAt = params.generatedAt ?? new Date().toISOString();
  const rows: Array<Array<unknown>> = [
    ['ESTSETUP — Captured Leads & Inquiries Report'],
    ['Organization', params.organization.businessName],
    ['Currency', params.organization.currency],
    ['Filter Scope', params.filterSummary || 'All leads'],
    ['Generated At', generatedAt],
    ['Total Leads', params.leads.length],
    [],
    [
      'Name',
      'Email',
      'Phone',
      'Contact Type',
      'Stage',
      'Source',
      'Chatbot / Bot Name',
      'Interested Property',
      `Budget (${params.organization.currency})`,
      'Preferred Date',
      'Assigned To',
      'Notes',
      'Created At',
    ],
  ];

  for (const lead of params.leads) {
    rows.push([
      lead.name,
      lead.email,
      lead.phone,
      lead.contactType,
      lead.stage,
      lead.source,
      lead.botName || (lead.source === 'Website Bot' ? 'Website Assistant' : '-'),
      lead.propertyName || '-',
      formatPlainNumber(lead.budget || 0),
      lead.preferredDate || '-',
      lead.assignedTo || 'Unassigned',
      lead.notes,
      lead.createdAt,
    ]);
  }

  return buildCsvDocument(rows);
}

export function buildLeadsPdfDoc(params: {
  organization: Organization;
  leads: Lead[];
  filterSummary?: string;
  generatedAt?: string;
}): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const currency = params.organization.currency;
  const generatedLabel = formatDateCell(params.generatedAt ?? new Date().toISOString());

  let y = drawPdfHeader(doc, {
    title: 'Leads & Visitor Inquiries Report',
    subtitle: `Scope: ${params.filterSummary || 'All captured leads'}`,
    organization: params.organization,
    generatedLabel,
  });

  const botLeadsCount = params.leads.filter((l) => l.source === 'Website Bot').length;
  const wonCount = params.leads.filter((l) => l.stage === 'Won').length;
  const scheduledCount = params.leads.filter((l) => l.stage === 'Viewing Scheduled').length;

  y = drawKpiStrip(doc, y, [
    { label: 'Total Leads', value: String(params.leads.length), hint: 'Matched export scope' },
    { label: 'From Chatbots', value: String(botLeadsCount), hint: 'Website Bot captures' },
    { label: 'Viewings Booked', value: String(scheduledCount), hint: 'Active tour pipeline' },
    { label: 'Won / Closed', value: String(wonCount), hint: 'Converted inquiries' },
  ]);

  const bodyRows =
    params.leads.length > 0
      ? params.leads.map((l) => [
          l.name,
          `${l.email}\n${l.phone || '-'}`,
          `${l.stage}\n(${l.contactType})`,
          l.botName ? `${l.source} · ${l.botName}` : l.source,
          l.propertyName || '-',
          l.budget > 0 ? formatCurrency(l.budget, currency) : '-',
          l.preferredDate || '-',
          l.notes.slice(0, 120),
        ])
      : [['No leads match the selected filter.', '-', '-', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: y,
    margin: { left: 36, right: 36, bottom: 48 },
    head: [['Lead Name', 'Contact', 'Stage', 'Source / Bot', 'Property', 'Budget', 'Date', 'Notes']],
    body: bodyRows,
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 5.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.4,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [17, 19, 24],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      0: { fontStyle: 'bold' },
      5: { halign: 'right' },
    },
  });

  addPageFooters(doc, `ESTSETUP · ${params.organization.businessName} · Leads Report`);
  return doc;
}

export function downloadLeadsCsv(params: {
  organization: Organization;
  leads: Lead[];
  filterSummary?: string;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `estsetup-leads-${slugifyFilename(params.organization.businessName)}-${dateStamp}.csv`;
  const csv = buildLeadsCsv(params);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

export function downloadLeadsPdf(params: {
  organization: Organization;
  leads: Lead[];
  filterSummary?: string;
}): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `estsetup-leads-${slugifyFilename(params.organization.businessName)}-${dateStamp}.pdf`;
  const doc = buildLeadsPdfDoc(params);
  const blob = doc.output('blob');
  triggerBlobDownload(blob, filename);
  return filename;
}
