import React, { useMemo, useState } from 'react';
import { Plus, Receipt, Search } from 'lucide-react';
import type {
  CurrencyCode,
  FinancialTransaction,
  Property,
  TransactionDraft,
  TransactionStatus,
  TransactionType,
} from '../types/domain';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Select,
  StatusTag,
  Textarea,
} from './ui';

interface TransactionsViewProps {
  transactions: FinancialTransaction[];
  properties: Property[];
  currency: CurrencyCode;
  openAddSignal: number;
  onRecordTransaction: (draft: TransactionDraft) => Promise<FinancialTransaction>;
}

const TX_TYPES: TransactionType[] = [
  'Sale',
  'Reservation Deposit',
  'Installment Payment',
  'Refund',
  'Commission',
];

const PAYMENT_METHODS: FinancialTransaction['paymentMethod'][] = [
  'Wire',
  'Bank Transfer',
  'Escrow',
  'Check',
  'Card',
  'Cash',
];

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  properties,
  currency,
  openAddSignal,
  onRecordTransaction,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'All'>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [propertyId, setPropertyId] = useState('');
  const [type, setType] = useState<TransactionType>('Installment Payment');
  const [status, setStatus] = useState<TransactionStatus>('Completed');
  const [amount, setAmount] = useState('');
  const [partyName, setPartyName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<FinancialTransaction['paymentMethod']>('Wire');
  const [notes, setNotes] = useState('');

  const lastSignalRef = React.useRef(openAddSignal);
  React.useEffect(() => {
    if (openAddSignal !== lastSignalRef.current) {
      lastSignalRef.current = openAddSignal;
      setFormOpen(true);
      setError('');
    }
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'All' && tx.type !== typeFilter) return false;
      if (!q) return true;
      return [tx.propertyName, tx.partyName, tx.referenceCode, tx.type, tx.notes]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [transactions, search, typeFilter]);

  const summary = useMemo(() => {
    const completed = transactions.filter((t) => t.status === 'Completed');
    const inflows = completed
      .filter((t) => t.type === 'Sale' || t.type === 'Reservation Deposit' || t.type === 'Installment Payment')
      .reduce((s, t) => s + t.amount, 0);
    const outflows = completed
      .filter((t) => t.type === 'Refund' || t.type === 'Commission')
      .reduce((s, t) => s + t.amount, 0);
    const deposits = completed
      .filter((t) => t.type === 'Reservation Deposit')
      .reduce((s, t) => s + t.amount, 0);
    return { inflows, outflows, deposits, net: inflows - outflows };
  }, [transactions]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    if (!partyName.trim()) {
      setError('Counterparty name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const prop = properties.find((p) => p.id === propertyId);
      await onRecordTransaction({
        propertyId: prop?.id ?? '',
        propertyName: prop?.name ?? 'General Portfolio',
        type,
        status,
        amount: numAmount,
        partyName: partyName.trim(),
        paymentMethod,
        referenceCode: '',
        notes: notes.trim(),
        idempotencyKey: `manual_${Date.now()}_${numAmount}`,
        occurredAt: new Date().toISOString(),
      });
      setFormOpen(false);
      setAmount('');
      setPartyName('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record transaction.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Core Workspace"
        title="Sales"
        description="Track property closings, reservation deposits, installment receipts, and commission outflows."
        nextStep="Record a deposit or closing directly here, or mark a property sold inside AI Assistant."
        actions={
          <Button
            variant="primary"
            size="sm"
            leadingIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => {
              setFormOpen(true);
              setError('');
            }}
          >
            Record sale
          </Button>
        }
      />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Sales ledger summary">
        <KpiCard
          label="Collected sales & payments"
          value={formatCurrency(summary.inflows, currency)}
          detail="Completed closings & deposits"
        />
        <KpiCard
          label="Net revenue ledger"
          value={formatCurrency(summary.net, currency)}
          detail="After refunds & commissions"
          tone="accent"
        />
        <KpiCard
          label="Reservation deposits"
          value={formatCurrency(summary.deposits, currency)}
          detail="Earnest money held"
        />
        <KpiCard
          label="Sales records logged"
          value={transactions.length}
          detail="Synced with AI & Properties"
        />
      </section>

      <section className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="tx-search" className="sr-only">
            Search transactions
          </label>
          <Input
            id="tx-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reference, property, or counterparty..."
            className="pl-9"
          />
        </div>

        <Select
          aria-label="Filter transactions by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'All')}
          className="w-auto min-w-[160px] text-xs font-medium"
        >
          <option value="All">All types</option>
          {TX_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </section>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Receipt className="w-5 h-5" aria-hidden="true" />}
          title="No matching transactions"
          description="Sales and deposits confirmed in AI Assistant or recorded manually appear in this ledger."
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFormOpen(true);
                setError('');
              }}
            >
              Record transaction
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile Ledger Cards */}
          <section className="md:hidden space-y-3" aria-label="Sales ledger cards">
            {filtered.map((tx) => {
              const isOutflow = tx.type === 'Refund' || tx.type === 'Commission';
              return (
                <Card key={tx.id} padding="sm" className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#111318] truncate">
                        {tx.propertyName}
                      </div>
                      <div className="text-xs text-[#6E7785] truncate">
                        {tx.partyName} · <span className="font-mono">{tx.referenceCode}</span>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                        isOutflow ? 'text-[#B91C1C]' : 'text-[#111318]'
                      }`}
                    >
                      {isOutflow ? '−' : '+'}
                      {formatCurrency(tx.amount, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F2F5] text-xs">
                    <span className="text-[#4E5663]">
                      {tx.type} · {tx.paymentMethod}
                    </span>
                    <StatusTag tone={tx.status === 'Completed' ? 'success' : 'warning'}>
                      {tx.status}
                    </StatusTag>
                  </div>
                </Card>
              );
            })}
          </section>

          {/* Desktop Ledger Table */}
          <Card padding="none" className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785] bg-[#FAFAFB]">
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Property</th>
                  <th className="py-3 px-4">Type · Method</th>
                  <th className="py-3 px-4">Party</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F5] text-sm">
                {filtered.map((tx) => {
                  const isOutflow = tx.type === 'Refund' || tx.type === 'Commission';
                  return (
                    <tr key={tx.id} className="hover:bg-[#F8F9FB] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs text-[#111318]">
                        {tx.referenceCode}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#111318]">
                        {tx.propertyName}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                        {tx.type}
                        <span className="mx-1.5 text-[#CBD2DB]">·</span>
                        {tx.paymentMethod}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4E5663]">{tx.partyName}</td>
                      <td className="py-3.5 px-4">
                        <StatusTag tone={tx.status === 'Completed' ? 'success' : 'warning'}>
                          {tx.status}
                        </StatusTag>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">
                        {formatRelativeDate(tx.occurredAt)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums ${
                          isOutflow ? 'text-[#B91C1C]' : 'text-[#111318]'
                        }`}
                      >
                        {isOutflow ? '−' : '+'}
                        {formatCurrency(tx.amount, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Record transaction"
        subtitle="Log a sale, earnest deposit, installment, or commission payout."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <ErrorBanner message={error} />}

          <div className="space-y-3">
            <div>
              <FieldLabel htmlFor="tx-prop">Property</FieldLabel>
              <Select
                id="tx-prop"
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
              >
                <option value="">General portfolio</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (#{p.code})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="tx-type">Type</FieldLabel>
                <Select
                  id="tx-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as TransactionType)}
                >
                  {TX_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="tx-method">Method</FieldLabel>
                <Select
                  id="tx-method"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as FinancialTransaction['paymentMethod'])
                  }
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="tx-amount">Amount ({currency})</FieldLabel>
                <Input
                  id="tx-amount"
                  type="number"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="tx-status">Status</FieldLabel>
                <Select
                  id="tx-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                >
                  <option value="Completed">Completed</option>
                  <option value="Pending">Pending</option>
                  <option value="Cancelled">Cancelled</option>
                </Select>
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="tx-party">Counterparty name</FieldLabel>
              <Input
                id="tx-party"
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="tx-notes">Notes</FieldLabel>
              <Textarea
                id="tx-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#F0F2F5]">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Recording...' : 'Save transaction'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
