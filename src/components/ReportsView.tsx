import {useEffect, useState} from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type {CurrencyCode, InventoryItem, MonthlyReportSummary, UserRole} from '../types';
import {apiRequest} from '../utils/api';
import {
  exportMonthlySalesCSV,
  exportMonthlySalesPDF,
  formatCurrency,
  formatDateTime,
  formatMonthLabel,
} from '../utils/formatters';

interface ReportsViewProps {
  token: string;
  userRole: UserRole;
  currency: CurrencyCode;
  items: InventoryItem[];
  onDataChanged: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export default function ReportsView({
  token,
  userRole,
  currency,
  items,
  onDataChanged,
  onNotify,
}: ReportsViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [report, setReport] = useState<MonthlyReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [saleItemId, setSaleItemId] = useState('');
  const [saleSource, setSaleSource] = useState<'stock' | 'display'>('stock');
  const [saleQty, setSaleQty] = useState('1');
  const [savingSale, setSavingSale] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  const loadReport = async (month: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<MonthlyReportSummary>(
        `/api/reports/monthly?month=${encodeURIComponent(month)}`,
        {token},
      );
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load monthly sales report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport(selectedMonth);
  }, [selectedMonth, token]);

  const handleOpenSaleModal = () => {
    const firstAvailable = items.find((i) => i.stockQty > 0 || i.displayQty > 0) ?? items[0];
    setSaleItemId(firstAvailable?.id ?? '');
    setSaleSource(firstAvailable && firstAvailable.stockQty > 0 ? 'stock' : 'display');
    setSaleQty('1');
    setSaleError(null);
    setSaleModalOpen(true);
  };

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError(null);
    const qty = Number(saleQty);
    if (!saleItemId) {
      setSaleError('Please select an inventory item.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      setSaleError('Quantity sold must be at least 1.');
      return;
    }

    setSavingSale(true);
    try {
      await apiRequest('/api/sales', {
        method: 'POST',
        token,
        body: {
          itemId: saleItemId,
          source: saleSource,
          qtySold: qty,
        },
      });
      setSaleModalOpen(false);
      await Promise.all([loadReport(selectedMonth), onDataChanged()]);
      onNotify('Sale recorded and monthly report updated.');
    } catch (err) {
      setSaleError(err instanceof Error ? err.message : 'Failed to record sale.');
    } finally {
      setSavingSale(false);
    }
  };

  const handleVoidSale = async (saleId: string) => {
    try {
      await apiRequest(`/api/sales/${saleId}`, {
        method: 'DELETE',
        token,
      });
      await Promise.all([loadReport(selectedMonth), onDataChanged()]);
      onNotify('Sale entry removed from ledger.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove sale.', 'error');
    }
  };

  const maxTrendRevenue = report
    ? Math.max(...report.monthlyTrend.map((m) => m.revenue), 1)
    : 1;

  const avgOrderValue =
    report && report.transactionCount > 0 ? report.totalRevenue / report.transactionCount : 0;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">Automated Monthly Sales Reports</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Generated automatically from inventory sales and &ldquo;-&rdquo; quantity decrements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[190px]">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Select reporting month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px] cursor-pointer"
              >
                {(report?.availableMonths ?? [selectedMonth]).map((month) => (
                  <option key={month} value={month}>
                    {formatMonthLabel(month)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => report && exportMonthlySalesCSV(report, currency)}
              disabled={!report || report.transactions.length === 0}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => report && exportMonthlySalesPDF(report, currency)}
              disabled={!report || report.transactions.length === 0}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-blue-700" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={handleOpenSaleModal}
              disabled={items.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Multi-Unit Sale</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : report ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Gross Monthly Revenue</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums truncate">
                {formatCurrency(report.totalRevenue, currency)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">{formatMonthLabel(report.monthKey)}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Units Sold</span>
                <Receipt className="w-4 h-4 text-blue-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {report.totalUnitsSold.toLocaleString()}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Deducted from stock &amp; display</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <span className="text-xs font-semibold text-slate-500">Transactions</span>
              <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {report.transactionCount.toLocaleString()}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Logged sales entries</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <span className="text-xs font-semibold text-slate-500">Average Sale Value</span>
              <p className="mt-2 text-2xl font-bold text-[#0B1E40] font-mono tabular-nums truncate">
                {formatCurrency(avgOrderValue, currency)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Per transaction</p>
            </div>
          </div>

          {/* Trend & Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <h3 className="text-sm font-bold text-slate-900">Monthly Revenue Trend</h3>
              <p className="text-xs text-slate-500 mt-0.5">Last 6 active reporting months</p>

              <div className="mt-5 space-y-3">
                {report.monthlyTrend.map((point) => {
                  const pct = Math.max(2, Math.round((point.revenue / maxTrendRevenue) * 100));
                  const isCurrent = point.monthKey === report.monthKey;
                  return (
                    <button
                      key={point.monthKey}
                      type="button"
                      onClick={() => setSelectedMonth(point.monthKey)}
                      className={`w-full text-left p-2 rounded-xl transition-colors cursor-pointer ${
                        isCurrent ? 'bg-blue-50/70 ring-1 ring-blue-300' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-slate-800">
                          {formatMonthLabel(point.monthKey)}
                        </span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatCurrency(point.revenue, currency)} · {point.unitsSold} units
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isCurrent ? 'bg-blue-700' : 'bg-[#0B1E40]/70'
                          }`}
                          style={{width: point.revenue > 0 ? `${pct}%` : '0%'}}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <h3 className="text-sm font-bold text-slate-900">Sales by Category</h3>
              <p className="text-xs text-slate-500 mt-0.5">{formatMonthLabel(report.monthKey)}</p>

              {report.categoryBreakdown.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No category sales recorded in {formatMonthLabel(report.monthKey)} yet.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {report.categoryBreakdown.map((cat) => (
                    <div key={cat.category} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{cat.category}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{cat.unitsSold} units sold</p>
                      </div>
                      <p className="font-mono text-xs font-bold text-[#0B1E40] tabular-nums">
                        {formatCurrency(cat.revenue, currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Itemized Transactions Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Monthly Sales Ledger — {formatMonthLabel(report.monthKey)}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {report.transactions.length} recorded transactions
                </p>
              </div>
            </div>

            {report.transactions.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-slate-700">No sales logged for this month</p>
                <p className="text-xs text-slate-500 mt-1">
                  Tap the &ldquo;-&rdquo; stepper button in Inventory or use &ldquo;Record Multi-Unit Sale&rdquo; above.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                        <th className="py-3 px-5">Timestamp</th>
                        <th className="py-3 px-3">Item</th>
                        <th className="py-3 px-3">Category · Source</th>
                        <th className="py-3 px-3 text-right">Qty</th>
                        <th className="py-3 px-3 text-right">Unit Price</th>
                        <th className="py-3 px-3 text-right">Total</th>
                        <th className="py-3 px-3">Staff</th>
                        {userRole === 'admin' && <th className="py-3 px-5 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {report.transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateTime(tx.timestamp)}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">{tx.brand}</p>
                            <p className="text-xs text-slate-500">{tx.model}</p>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600">
                            {tx.category} · {tx.source}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {tx.qtySold}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {formatCurrency(tx.unitPrice, currency)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums">
                            {formatCurrency(tx.totalAmount, currency)}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600">{tx.soldBy}</td>
                          {userRole === 'admin' && (
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => handleVoidSale(tx.id)}
                                aria-label={`Void sale ${tx.id}`}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile List */}
                <div className="md:hidden divide-y divide-slate-100">
                  {report.transactions.map((tx) => (
                    <div key={tx.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {tx.brand} {tx.model}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {tx.category} · {tx.qtySold} unit(s) from {tx.source}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {formatDateTime(tx.timestamp)} · by {tx.soldBy}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          {formatCurrency(tx.totalAmount, currency)}
                        </p>
                        {userRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleVoidSale(tx.id)}
                            className="mt-1 text-[11px] font-medium text-red-600 hover:underline"
                          >
                            Void
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      ) : null}

      {/* Record Multi-Unit Sale Modal */}
      {saleModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Record Multi-Unit Sale</h3>
              <button
                type="button"
                onClick={() => setSaleModalOpen(false)}
                aria-label="Close modal"
                className="w-10 h-10 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {saleError && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {saleError}
              </div>
            )}

            <form onSubmit={handleRecordSale} className="space-y-4">
              <div>
                <label htmlFor="sale-item" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product / Model
                </label>
                <select
                  id="sale-item"
                  value={saleItemId}
                  onChange={(e) => setSaleItemId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                >
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.brand} {item.model} (Stock: {item.stockQty}, Display: {item.displayQty})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sale-source" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Deduct From
                  </label>
                  <select
                    id="sale-source"
                    value={saleSource}
                    onChange={(e) => setSaleSource(e.target.value as 'stock' | 'display')}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  >
                    <option value="stock">Warehouse Stock</option>
                    <option value="display">Floor Display</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sale-qty" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Quantity Sold
                  </label>
                  <input
                    id="sale-qty"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={saleQty}
                    onChange={(e) => setSaleQty(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSaleModalOpen(false)}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl min-h-[44px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSale}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] disabled:opacity-60 rounded-xl min-h-[44px] cursor-pointer"
                >
                  {savingSale ? 'Recording...' : 'Record Sale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
