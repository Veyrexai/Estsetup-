import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import type { CurrencyCode, MonthlyTimelinePoint, Property } from '../types/domain';
import {
  calculatePortfolioTimeline,
  formatCompactCurrency,
  formatCurrency,
} from '../lib/businessLogic';

interface PortfolioGrowthChartProps {
  properties: Property[];
  currency: CurrencyCode;
  onViewPortfolio: () => void;
}

type RangeOption = 3 | 6 | 12;
type ViewMode = 'combined' | 'revenue' | 'growth';

const RANGE_OPTIONS: Array<{ value: RangeOption; label: string }> = [
  { value: 3, label: '3M' },
  { value: 6, label: '6M' },
  { value: 12, label: '12M' },
];

const VIEW_MODES: Array<{ value: ViewMode; label: string }> = [
  { value: 'combined', label: 'Combined' },
  { value: 'revenue', label: 'Revenue' },
  { value: 'growth', label: 'Growth' },
];

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyTimelinePoint }>;
  currency: CurrencyCode;
  viewMode: ViewMode;
  showRevenue: boolean;
  showPortfolio: boolean;
}

const ChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  currency,
  viewMode,
  showRevenue,
  showPortfolio,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  const displayRevenue = viewMode === 'revenue' || (viewMode === 'combined' && showRevenue);
  const displayPortfolio = viewMode === 'growth' || (viewMode === 'combined' && showPortfolio);

  return (
    <div className="bg-white border border-[#E4E7EB] rounded-lg px-3.5 py-3 shadow-[0_8px_24px_rgba(17,19,24,0.08)] min-w-[200px]">
      <div className="text-xs font-semibold text-[#111318] pb-2 mb-2 border-b border-[#F1F3F5]">
        {point.label}
      </div>
      <div className="space-y-1.5 text-xs">
        {displayRevenue && (
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#4E5663]">
              <span className="w-2 h-2 rounded-xs bg-[#111318] shrink-0" aria-hidden="true" />
              Revenue
            </span>
            <span className="font-mono font-medium text-[#111318] tabular-nums">
              {formatCurrency(point.revenue, currency)}
            </span>
          </div>
        )}
        {viewMode === 'revenue' && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#6E7785] pl-3.5">Cumulative</span>
            <span className="font-mono text-[#4E5663] tabular-nums">
              {formatCurrency(point.cumulativeRevenue, currency)}
            </span>
          </div>
        )}
        {displayPortfolio && (
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#4E5663]">
              <span className="w-2 h-2 rounded-full bg-[#0F766E] shrink-0" aria-hidden="true" />
              Portfolio value
            </span>
            <span className="font-mono font-medium text-[#111318] tabular-nums">
              {formatCurrency(point.portfolioValue, currency)}
            </span>
          </div>
        )}
        <div className="pt-1.5 mt-1.5 border-t border-[#F1F3F5] flex items-center justify-between text-[11px] text-[#6E7785] tabular-nums">
          <span>
            {point.propertyCount} {point.propertyCount === 1 ? 'property' : 'properties'}
          </span>
          <span>
            {point.soldCount} {point.soldCount === 1 ? 'sale' : 'sales'} closed
          </span>
        </div>
      </div>
    </div>
  );
};

export const PortfolioGrowthChart: React.FC<PortfolioGrowthChartProps> = ({
  properties,
  currency,
  onViewPortfolio,
}) => {
  const [range, setRange] = useState<RangeOption>(6);
  const [viewMode, setViewMode] = useState<ViewMode>('combined');
  const [showRevenue, setShowRevenue] = useState(true);
  const [showPortfolio, setShowPortfolio] = useState(true);

  const timeline = useMemo(
    () => calculatePortfolioTimeline(properties, range),
    [properties, range]
  );

  const summary = useMemo(() => {
    const periodRevenue = timeline.reduce((sum, pt) => sum + pt.revenue, 0);
    const periodSales = timeline.reduce((sum, pt) => sum + pt.soldCount, 0);
    const startValue = timeline[0]?.portfolioValue ?? 0;
    const endValue = timeline[timeline.length - 1]?.portfolioValue ?? 0;
    const valueDelta = endValue - startValue;
    const growthPercent =
      startValue > 0 ? Math.round((valueDelta / startValue) * 1000) / 10 : null;

    return { periodRevenue, periodSales, startValue, endValue, valueDelta, growthPercent };
  }, [timeline]);

  const effectiveShowRevenue =
    viewMode === 'revenue' || (viewMode === 'combined' && showRevenue);
  const effectiveShowPortfolio =
    viewMode === 'growth' || (viewMode === 'combined' && showPortfolio);

  const toggleRevenue = () => {
    if (showRevenue && !showPortfolio) return; // keep at least one series visible
    setShowRevenue((v) => !v);
  };

  const togglePortfolio = () => {
    if (showPortfolio && !showRevenue) return;
    setShowPortfolio((v) => !v);
  };

  const formatAxisCurrency = (val: number) => {
    if (val === 0) return '$0';
    if (Math.abs(val) >= 1_000_000) {
      return `$${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}M`;
    }
    return `$${Math.round(val / 1000)}k`;
  };

  return (
    <div className="lg:col-span-2 bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col">
      {/* Header row with title + range & mode controls */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-[#111318]">
            Monthly revenue &amp; portfolio growth
          </h3>
          <p className="text-xs text-[#6E7785] mt-0.5">
            Closed sales, deposits, and cumulative portfolio valuation over the last {range} months
          </p>
        </div>

        <button
          type="button"
          onClick={onViewPortfolio}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#4E5663] hover:text-[#111318] transition-colors cursor-pointer whitespace-nowrap self-start"
        >
          <span>View portfolio</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Live summary row + interactive controls */}
      <div className="mt-5 pb-4 border-b border-[#F1F3F5] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
          <div>
            <div className="text-[11px] font-medium text-[#6E7785]">Period revenue</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-display text-xl font-semibold text-[#111318] tabular-nums tracking-tight">
                {formatCompactCurrency(summary.periodRevenue, currency)}
              </span>
              <span className="text-xs text-[#6E7785] tabular-nums">
                {summary.periodSales} {summary.periodSales === 1 ? 'sale' : 'sales'}
              </span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#6E7785]">Portfolio value</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-display text-xl font-semibold text-[#111318] tabular-nums tracking-tight">
                {formatCompactCurrency(summary.endValue, currency)}
              </span>
              {summary.growthPercent !== null && (
                <span
                  className={`text-xs font-medium tabular-nums ${
                    summary.valueDelta > 0
                      ? 'text-[#0F766E]'
                      : summary.valueDelta < 0
                        ? 'text-[#B91C1C]'
                        : 'text-[#6E7785]'
                  }`}
                >
                  {summary.valueDelta > 0 ? '+' : ''}
                  {summary.growthPercent}%
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="inline-flex items-center p-0.5 bg-[#ECEEF1] rounded-lg"
            role="tablist"
            aria-label="Chart view mode"
          >
            {VIEW_MODES.map((mode) => {
              const active = viewMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(mode.value)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#4E5663] hover:text-[#111318]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex items-center p-0.5 bg-[#ECEEF1] rounded-lg"
            role="tablist"
            aria-label="Chart timeframe"
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRange(opt.value)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    active
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#4E5663] hover:text-[#111318]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Interactive legend toggles (Combined mode) or quiet key */}
      <div className="mt-3 mb-2 flex items-center gap-4 text-xs">
        {viewMode === 'combined' ? (
          <>
            <button
              type="button"
              onClick={toggleRevenue}
              aria-pressed={showRevenue}
              className={`inline-flex items-center gap-1.5 transition-opacity cursor-pointer ${
                showRevenue ? 'opacity-100 text-[#111318]' : 'opacity-40 text-[#6E7785]'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-xs bg-[#111318] shrink-0" aria-hidden="true" />
              <span>Monthly revenue</span>
            </button>
            <button
              type="button"
              onClick={togglePortfolio}
              aria-pressed={showPortfolio}
              className={`inline-flex items-center gap-1.5 transition-opacity cursor-pointer ${
                showPortfolio ? 'opacity-100 text-[#111318]' : 'opacity-40 text-[#6E7785]'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E] shrink-0" aria-hidden="true" />
              <span>Portfolio value</span>
            </button>
          </>
        ) : viewMode === 'revenue' ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-[#4E5663]">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#111318] shrink-0" aria-hidden="true" />
              <span>Monthly revenue</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#4E5663]">
              <span className="w-3 h-0.5 bg-[#0F766E] shrink-0" aria-hidden="true" />
              <span>Cumulative revenue</span>
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[#4E5663]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E] shrink-0" aria-hidden="true" />
            <span>Cumulative portfolio value</span>
          </span>
        )}
      </div>

      {/* Chart Canvas */}
      {properties.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-sm text-[#6E7785] text-center px-6">
          Add properties or record sales to visualize monthly revenue and portfolio growth.
        </div>
      ) : (
        <div className="h-64 w-full mt-1" data-testid="portfolio-growth-chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={timeline} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="portfolioValueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F766E" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="#0F766E" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#F1F3F5" vertical={false} />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#6E7785', fontSize: 12 }}
                interval={range === 12 ? 1 : 0}
              />
              <YAxis
                yAxisId="left"
                axisLine={false}
                tickLine={false}
                width={56}
                tick={{ fill: '#6E7785', fontSize: 11 }}
                tickFormatter={formatAxisCurrency}
              />
              {viewMode === 'combined' && effectiveShowRevenue && effectiveShowPortfolio && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tick={{ fill: '#0F766E', fontSize: 11 }}
                  tickFormatter={formatAxisCurrency}
                />
              )}
              <Tooltip
                cursor={{ fill: '#F8F9FA' }}
                content={
                  <ChartTooltip
                    currency={currency}
                    viewMode={viewMode}
                    showRevenue={showRevenue}
                    showPortfolio={showPortfolio}
                  />
                }
              />

              {effectiveShowRevenue && (
                <Bar
                  yAxisId="left"
                  dataKey="revenue"
                  name="Monthly revenue"
                  fill="#111318"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={range === 12 ? 26 : 42}
                />
              )}

              {viewMode === 'revenue' && (
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="cumulativeRevenue"
                  name="Cumulative revenue"
                  stroke="#0F766E"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#FFFFFF', stroke: '#0F766E', strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              )}

              {effectiveShowPortfolio && (
                <Area
                  yAxisId={viewMode === 'combined' && effectiveShowRevenue ? 'right' : 'left'}
                  type="monotone"
                  dataKey="portfolioValue"
                  name="Portfolio value"
                  stroke="#0F766E"
                  strokeWidth={2.25}
                  fill="url(#portfolioValueFill)"
                  dot={{ r: 3, fill: '#FFFFFF', stroke: '#0F766E', strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
