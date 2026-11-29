import {useMemo, useState} from 'react';
import {ArrowUpDown, Filter, Layers, Package, Store, TrendingUp} from 'lucide-react';
import {INVENTORY_CATEGORIES} from '../types';
import type {CurrencyCode, InventoryItem} from '../types';
import {formatCurrency, formatMonthLabel} from '../utils/formatters';

interface OverviewViewProps {
  items: InventoryItem[];
  currency: CurrencyCode;
  currentMonthSummary: {
    monthKey: string;
    revenue: number;
    unitsSold: number;
  };
  onGoToInventory: () => void;
  onGoToReports: () => void;
}

type BrandSortMode =
  | 'brand-asc'
  | 'brand-desc'
  | 'value-desc'
  | 'value-asc'
  | 'qty-desc';

interface BrandAggregate {
  brand: string;
  modelCount: number;
  displayQty: number;
  stockQty: number;
  displayValue: number;
  stockValue: number;
  totalValue: number;
}

export default function OverviewView({
  items,
  currency,
  currentMonthSummary,
  onGoToInventory,
  onGoToReports,
}: OverviewViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [brandSort, setBrandSort] = useState<BrandSortMode>('brand-asc');

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'All') return items;
    return items.filter((item) => item.category === selectedCategory);
  }, [items, selectedCategory]);

  const totals = useMemo(() => {
    let displayQty = 0;
    let stockQty = 0;
    let displayValue = 0;
    let stockValue = 0;

    for (const item of filteredItems) {
      displayQty += item.displayQty;
      stockQty += item.stockQty;
      displayValue += item.displayQty * item.unitPrice;
      stockValue += item.stockQty * item.unitPrice;
    }

    return {
      skuCount: filteredItems.length,
      displayQty,
      stockQty,
      totalQty: displayQty + stockQty,
      displayValue,
      stockValue,
      combinedValue: displayValue + stockValue,
    };
  }, [filteredItems]);

  const brandRows = useMemo(() => {
    const map = new Map<string, BrandAggregate>();

    for (const item of filteredItems) {
      const key = item.brand.trim();
      const existing = map.get(key) ?? {
        brand: key,
        modelCount: 0,
        displayQty: 0,
        stockQty: 0,
        displayValue: 0,
        stockValue: 0,
        totalValue: 0,
      };
      const dVal = item.displayQty * item.unitPrice;
      const sVal = item.stockQty * item.unitPrice;
      existing.modelCount += 1;
      existing.displayQty += item.displayQty;
      existing.stockQty += item.stockQty;
      existing.displayValue += dVal;
      existing.stockValue += sVal;
      existing.totalValue += dVal + sVal;
      map.set(key, existing);
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      switch (brandSort) {
        case 'brand-asc':
          return a.brand.localeCompare(b.brand);
        case 'brand-desc':
          return b.brand.localeCompare(a.brand);
        case 'value-desc':
          return b.totalValue - a.totalValue;
        case 'value-asc':
          return a.totalValue - b.totalValue;
        case 'qty-desc':
          return b.displayQty + b.stockQty - (a.displayQty + a.stockQty);
      }
    });
    return list;
  }, [filteredItems, brandSort]);

  const categoryBreakdown = useMemo(() => {
    const summary = INVENTORY_CATEGORIES.map((category) => {
      const catItems = items.filter((i) => i.category === category);
      const displayValue = catItems.reduce((s, i) => s + i.displayQty * i.unitPrice, 0);
      const stockValue = catItems.reduce((s, i) => s + i.stockQty * i.unitPrice, 0);
      const units = catItems.reduce((s, i) => s + i.displayQty + i.stockQty, 0);
      return {
        category,
        displayValue,
        stockValue,
        totalValue: displayValue + stockValue,
        units,
      };
    });
    const maxVal = Math.max(...summary.map((s) => s.totalValue), 1);
    return {rows: summary, maxVal};
  }, [items]);

  return (
    <div className="space-y-6">
      {/* Overview Header & Required Dropdown Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">Inventory &amp; Valuation Overview</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Select a product category to inspect stock and display values, and sort brands listed below.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:w-auto">
            {/* Category Filter Dropdown */}
            <div className="min-w-[210px]">
              <label
                htmlFor="overview-category-select"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Category Filter
              </label>
              <div className="relative">
                <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="overview-category-select"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px] cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {INVENTORY_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Brand Sort Dropdown */}
            <div className="min-w-[210px]">
              <label
                htmlFor="overview-brand-sort"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Sort Brands Listed
              </label>
              <div className="relative">
                <ArrowUpDown className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="overview-brand-sort"
                  value={brandSort}
                  onChange={(e) => setBrandSort(e.target.value as BrandSortMode)}
                  className="w-full pl-9 pr-8 py-2 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px] cursor-pointer"
                >
                  <option value="brand-asc">Brand Name (A to Z)</option>
                  <option value="brand-desc">Brand Name (Z to A)</option>
                  <option value="value-desc">Total Value (High to Low)</option>
                  <option value="value-asc">Total Value (Low to High)</option>
                  <option value="qty-desc">Total Units (High to Low)</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Stock Value</span>
            <Package className="w-4 h-4 text-blue-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {formatCurrency(totals.stockValue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {totals.stockQty.toLocaleString()} units in warehouse ·{' '}
            {selectedCategory === 'All' ? 'All categories' : selectedCategory}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Display Value</span>
            <Store className="w-4 h-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {formatCurrency(totals.displayValue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {totals.displayQty.toLocaleString()} floor display units ·{' '}
            {selectedCategory === 'All' ? 'All categories' : selectedCategory}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Combined Asset Value</span>
            <Layers className="w-4 h-4 text-slate-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0B1E40] font-mono tabular-nums truncate">
            {formatCurrency(totals.combinedValue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {totals.skuCount} models · {totals.totalQty.toLocaleString()} total units
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToReports}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Monthly Sales</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums truncate">
            {formatCurrency(currentMonthSummary.revenue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {currentMonthSummary.unitsSold.toLocaleString()} units sold · {formatMonthLabel(currentMonthSummary.monthKey)}
          </p>
        </button>
      </div>

      {/* Main Content Split: Brand Breakdown + Category Valuation Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Brand Valuation Breakdown */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Brands Listed {selectedCategory !== 'All' ? `in ${selectedCategory}` : '(All Categories)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {brandRows.length} {brandRows.length === 1 ? 'brand' : 'brands'} · Sorted automatically
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToInventory}
              className="px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Stock
            </button>
          </div>

          {brandRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-700">
                No items recorded {selectedCategory !== 'All' ? `for ${selectedCategory}` : 'yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Add appliances or products in the Inventory tab to calculate brand stock and display values.
              </p>
              <button
                type="button"
                onClick={onGoToInventory}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] rounded-xl transition-colors cursor-pointer"
              >
                Add Inventory Item
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-3 px-5">Brand</th>
                      <th className="py-3 px-3 text-right">Models</th>
                      <th className="py-3 px-3 text-right">Display Qty</th>
                      <th className="py-3 px-3 text-right">Display Value</th>
                      <th className="py-3 px-3 text-right">Stock Qty</th>
                      <th className="py-3 px-3 text-right">Stock Value</th>
                      <th className="py-3 px-5 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {brandRows.map((row) => (
                      <tr key={row.brand} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-5 font-semibold text-slate-900">{row.brand}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {row.modelCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {row.displayQty}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-sky-700 tabular-nums">
                          {formatCurrency(row.displayValue, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {row.stockQty}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-blue-700 tabular-nums">
                          {formatCurrency(row.stockValue, currency)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(row.totalValue, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-slate-100">
                {brandRows.map((row) => (
                  <div key={row.brand} className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{row.brand}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{row.modelCount} models</p>
                      </div>
                      <p className="text-sm font-bold font-mono text-[#0B1E40] tabular-nums">
                        {formatCurrency(row.totalValue, currency)}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                      <div className="bg-slate-50 rounded-lg px-3 py-2">
                        <p className="text-slate-500">Display ({row.displayQty})</p>
                        <p className="font-mono font-semibold text-sky-700 tabular-nums mt-0.5">
                          {formatCurrency(row.displayValue, currency)}
                        </p>
                      </div>
                      <div className="bg-slate-50 rounded-lg px-3 py-2">
                        <p className="text-slate-500">Stock ({row.stockQty})</p>
                        <p className="font-mono font-semibold text-blue-700 tabular-nums mt-0.5">
                          {formatCurrency(row.stockValue, currency)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Category Valuation Distribution */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Category Valuation Split</h3>
              <p className="text-xs text-slate-500 mt-0.5">Stock vs. Display across all 9 categories</p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-slate-600 mb-4">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0B1E40] inline-block" />
              <span>Stock</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" />
              <span>Display</span>
            </div>
          </div>

          <div className="space-y-3">
            {categoryBreakdown.rows.map((cat) => {
              const stockPct = Math.round((cat.stockValue / categoryBreakdown.maxVal) * 100);
              const displayPct = Math.round((cat.displayValue / categoryBreakdown.maxVal) * 100);
              const isSelected = selectedCategory === cat.category;

              return (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) => (prev === cat.category ? 'All' : cat.category))
                  }
                  className={`w-full text-left p-2 rounded-xl transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/80 ring-1 ring-blue-300' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-800 truncate">{cat.category}</span>
                    <span className="font-mono text-slate-600 tabular-nums ml-2 shrink-0">
                      {formatCurrency(cat.totalValue, currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-[#0B1E40] transition-all duration-200"
                      style={{width: `${stockPct}%`}}
                    />
                    <div
                      className="h-full bg-sky-500 transition-all duration-200"
                      style={{width: `${displayPct}%`}}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
