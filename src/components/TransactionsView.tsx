import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type {
  CurrencyCode,
  FinancialTransaction,
  Property,
  TransactionDraft,
  TransactionStatus,
  TransactionType,
} from '../types/domain';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';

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
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Financial ledger summary">
        {[
          { label: 'Total inflows', value: formatCurrency(summary.inflows, currency), sub: 'Completed sales & payments' },
          { label: 'Net ledger', value: formatCurrency(summary.net, currency), sub: 'After refunds & commissions' },
          { label: 'Reservation deposits', value: formatCurrency(summary.deposits, currency), sub: 'Earnest money held' },
          { label: 'Entries logged', value: String(transactions.length), sub: 'Idempotent ledger records' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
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
          <input
            id="tx-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reference, property, or counterparty..."
            className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
          />
        </div>

        <select
          aria-label="Filter transactions by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'All')}
          className="h-10 px-3 text-xs font-medium bg-white border border-[#D1D5DB] rounded-lg"
        >
          <option value="All">All types</option>
          {TX_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </section>

      <section className="bg-white border border-[#E4E7EB] rounded-xl overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#6E7785]">
            No transactions match your filters. Sales and payments confirmed in AI Chat automatically log here.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785]">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Property</th>
                <th className="py-3 px-4">Type · Method</th>
                <th className="py-3 px-4">Party</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F5] text-sm">
              {filtered.map((tx) => {
                const isOutflow = tx.type === 'Refund' || tx.type === 'Commission';
                return (
                  <tr key={tx.id} className="hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs text-[#111318]">{tx.referenceCode}</td>
                    <td className="py-3.5 px-4 text-xs font-medium text-[#111318]">{tx.propertyName}</td>
                    <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                      {tx.type}
                      <span className="mx-1.5 text-[#D1D5DB]">·</span>
                      {tx.paymentMethod}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#4E5663]">{tx.partyName}</td>
                    <td className={`py-3.5 px-4 text-xs font-medium ${tx.status === 'Completed' ? 'text-[#0F766E]' : 'text-[#B45309]'}`}>
                      {tx.status}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">
                      {formatRelativeDate(tx.occurredAt)}
                    </td>
                    <td className={`py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums ${isOutflow ? 'text-[#B91C1C]' : 'text-[#111318]'}`}>
                      {isOutflow ? '−' : '+'}
                      {formatCurrency(tx.amount, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Record financial transaction"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4 shadow-2xl animate-panel-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#111318]">Record transaction</h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close transaction modal"
                className="p-1.5 text-[#6E7785] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg p-3">
                {error}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label htmlFor="tx-prop" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Property
                </label>
                <select
                  id="tx-prop"
                  value={propertyId}
                  onChange={(e) => setPropertyId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                >
                  <option value="">General portfolio</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (#{p.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-type" className="block text-xs font-medium text-[#4E5663] mb-1">
                    Type
                  </label>
                  <select
                    id="tx-type"
                    value={type}
                    onChange={(e) => setType(e.target.value as TransactionType)}
                    className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    {TX_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-method" className="block text-xs font-medium text-[#4E5663] mb-1">
                    Method
                  </label>
                  <select
                    id="tx-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as FinancialTransaction['paymentMethod'])}
                    className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-amount" className="block text-xs font-medium text-[#4E5663] mb-1">
                    Amount ({currency})
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    min="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="tx-status" className="block text-xs font-medium text-[#4E5663] mb-1">
                    Status
                  </label>
                  <select
                    id="tx-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                    className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="Completed">Completed</option>
                    <option value="Pending">Pending</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="tx-party" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Counterparty name
                </label>
                <input
                  id="tx-party"
                  type="text"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="tx-notes" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Notes
                </label>
                <textarea
                  id="tx-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full p-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F3F5]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Recording...' : 'Save transaction'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
