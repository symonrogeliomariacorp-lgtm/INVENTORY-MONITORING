import {useMemo, useState} from 'react';
import {
  Download,
  FileSpreadsheet,
  Filter,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {INVENTORY_CATEGORIES} from '../types';
import type {CurrencyCode, InventoryCategory, InventoryItem, UserRole} from '../types';
import {apiRequest} from '../utils/api';
import {exportInventoryCSV, exportInventoryPDF, formatCurrency} from '../utils/formatters';

interface InventoryViewProps {
  token: string;
  userRole: UserRole;
  items: InventoryItem[];
  currency: CurrencyCode;
  onInventoryUpdated: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface ItemFormState {
  brand: string;
  model: string;
  category: InventoryCategory;
  displayQty: string;
  stockQty: string;
  unitPrice: string;
}

const DEFAULT_FORM: ItemFormState = {
  brand: '',
  model: '',
  category: 'Refrigerator',
  displayQty: '1',
  stockQty: '0',
  unitPrice: '',
};

export default function InventoryView({
  token,
  userRole,
  items,
  currency,
  onInventoryUpdated,
  onNotify,
}: InventoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [autoLogSaleOnMinus, setAutoLogSaleOnMinus] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, categoryFilter]);

  const openAddModal = () => {
    setEditingItem(null);
    setForm({
      ...DEFAULT_FORM,
      category:
        categoryFilter !== 'All' && (INVENTORY_CATEGORIES as readonly string[]).includes(categoryFilter)
          ? (categoryFilter as InventoryCategory)
          : 'Refrigerator',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setForm({
      brand: item.brand,
      model: item.model,
      category: item.category,
      displayQty: String(item.displayQty),
      stockQty: String(item.stockQty),
      unitPrice: String(item.unitPrice),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const brand = form.brand.trim();
    const model = form.model.trim();
    const unitPrice = Number(form.unitPrice);

    if (!brand || !model) {
      setFormError('Brand Name and Model Name are required.');
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setFormError('Please enter a valid unit price (0 or higher).');
      return;
    }

    setSavingForm(true);
    try {
      if (editingItem) {
        await apiRequest(`/api/inventory/${editingItem.id}`, {
          method: 'PATCH',
          token,
          body: {
            brand,
            model,
            category: form.category,
            unitPrice,
          },
        });
        onNotify(`Updated ${brand} ${model}.`);
      } else {
        const displayQty = Number(form.displayQty);
        const stockQty = Number(form.stockQty);
        if (!Number.isInteger(displayQty) || displayQty < 0 || !Number.isInteger(stockQty) || stockQty < 0) {
          setFormError('Display and Stock quantities must be whole numbers (0 or higher).');
          setSavingForm(false);
          return;
        }
        await apiRequest('/api/inventory', {
          method: 'POST',
          token,
          body: {
            brand,
            model,
            category: form.category,
            displayQty,
            stockQty,
            unitPrice,
          },
        });
        onNotify(`Added ${brand} ${model} to inventory.`);
      }
      setModalOpen(false);
      await onInventoryUpdated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleStepper = async (item: InventoryItem, target: 'display' | 'stock', delta: 1 | -1) => {
    const key = `${item.id}:${target}`;
    setBusyKey(key);
    try {
      const res = await apiRequest<{item: InventoryItem; saleRecord: {totalAmount: number} | null}>(
        `/api/inventory/${item.id}/adjust`,
        {
          method: 'POST',
          token,
          body: {
            target,
            delta,
            logSale: autoLogSaleOnMinus,
          },
        },
      );
      await onInventoryUpdated();
      if (delta === -1 && res.saleRecord) {
        onNotify(
          `Sold 1 ${item.brand} ${item.model} (${target}) · ${formatCurrency(res.saleRecord.totalAmount, currency)} logged to Monthly Report`,
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to adjust quantity.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (item: InventoryItem) => {
    setBusyKey(`${item.id}:delete`);
    try {
      await apiRequest(`/api/inventory/${item.id}`, {
        method: 'DELETE',
        token,
      });
      setConfirmDeleteId(null);
      await onInventoryUpdated();
      onNotify(`Removed ${item.brand} ${item.model}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete item.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-3 flex-1">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search brand or model..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
              />
            </div>

            <div className="relative sm:w-52">
              <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Filter inventory by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px] cursor-pointer"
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportInventoryCSV(filteredItems, currency, categoryFilter)}
              disabled={filteredItems.length === 0}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => exportInventoryPDF(filteredItems, currency, categoryFilter)}
              disabled={filteredItems.length === 0}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-blue-700" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] rounded-xl transition-colors flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Item</span>
            </button>
          </div>
        </div>

        {/* Auto-Sale Stepper Mode Toggle */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <p className="text-slate-500">
            Use the <span className="font-semibold text-slate-700">+</span> and{' '}
            <span className="font-semibold text-slate-700">-</span> mini buttons to adjust Display and Stock
            quantities.
          </p>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoLogSaleOnMinus}
              onChange={(e) => setAutoLogSaleOnMinus(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="font-medium text-slate-700">
              Auto-record Monthly Sale when tapping &ldquo;-&rdquo;
            </span>
          </label>
        </div>
      </div>

      {/* Empty State */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-14 text-center">
          <p className="text-base font-bold text-slate-900">
            {items.length === 0 ? 'No inventory items yet' : 'No matching items found'}
          </p>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? 'Start by adding your first appliance or home product with its Brand, Model, Category, Display/Stock quantity, and Unit Price.'
              : 'Try adjusting your search query or category filter.'}
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Item</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                    <th className="py-3.5 px-5">Brand &amp; Model</th>
                    <th className="py-3.5 px-3">Category</th>
                    <th className="py-3.5 px-3 text-right">Unit Price</th>
                    <th className="py-3.5 px-3 text-center">Display Qty</th>
                    <th className="py-3.5 px-3 text-center">Stock Qty</th>
                    <th className="py-3.5 px-3 text-right">Display + Stock Value</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => {
                    const displayValue = item.displayQty * item.unitPrice;
                    const stockValue = item.stockQty * item.unitPrice;
                    const totalValue = displayValue + stockValue;
                    const isLowStock = item.displayQty + item.stockQty <= 2;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <p className="font-bold text-slate-900">{item.brand}</p>
                          <p className="text-xs text-slate-500">{item.model}</p>
                        </td>
                        <td className="py-3.5 px-3 text-xs font-medium text-slate-700">{item.category}</td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-900 tabular-nums">
                          {formatCurrency(item.unitPrice, currency)}
                        </td>

                        {/* Display Qty Stepper */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease display quantity for ${item.brand} ${item.model}`}
                              disabled={item.displayQty <= 0 || busyKey === `${item.id}:display`}
                              onClick={() => handleStepper(item, 'display', -1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-9 text-center font-mono text-sm font-bold text-sky-800 tabular-nums">
                              {item.displayQty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase display quantity for ${item.brand} ${item.model}`}
                              disabled={busyKey === `${item.id}:display`}
                              onClick={() => handleStepper(item, 'display', 1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        {/* Stock Qty Stepper */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease stock quantity for ${item.brand} ${item.model}`}
                              disabled={item.stockQty <= 0 || busyKey === `${item.id}:stock`}
                              onClick={() => handleStepper(item, 'stock', -1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-9 text-center font-mono text-sm font-bold text-[#0B1E40] tabular-nums">
                              {item.stockQty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase stock quantity for ${item.brand} ${item.model}`}
                              disabled={busyKey === `${item.id}:stock`}
                              onClick={() => handleStepper(item, 'stock', 1)}
                              className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        {/* Values */}
                        <td className="py-3.5 px-3 text-right">
                          <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                            {formatCurrency(totalValue, currency)}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            D: {formatCurrency(displayValue, currency)} · S: {formatCurrency(stockValue, currency)}
                          </p>
                          {isLowStock && (
                            <p className="text-[11px] font-semibold text-amber-700 mt-0.5">Low total stock</p>
                          )}
                        </td>

                        {/* Edit / Delete */}
                        <td className="py-3.5 px-5 text-right">
                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                disabled={busyKey === `${item.id}:delete`}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit ${item.brand} ${item.model}`}
                                className="w-9 h-9 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {userRole === 'admin' && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label={`Delete ${item.brand} ${item.model}`}
                                  className="w-9 h-9 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Android Touch Cards */}
          <div className="lg:hidden space-y-3">
            {filteredItems.map((item) => {
              const displayValue = item.displayQty * item.unitPrice;
              const stockValue = item.stockQty * item.unitPrice;
              const totalValue = displayValue + stockValue;
              const isLowStock = item.displayQty + item.stockQty <= 2;

              return (
                <div key={item.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-slate-900 truncate">{item.brand}</p>
                      <p className="text-sm text-slate-600 truncate">{item.model}</p>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {item.category} · {formatCurrency(item.unitPrice, currency)} / unit
                        {isLowStock ? ' · Low stock' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        aria-label={`Edit ${item.brand} ${item.model}`}
                        className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {userRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId((prev) => (prev === item.id ? null : item.id))
                          }
                          aria-label={`Delete ${item.brand} ${item.model}`}
                          className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmDeleteId === item.id && (
                    <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                      <span className="text-xs font-medium text-red-700">Delete this item?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Touch-friendly +/- Mini Stepper Controls */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-50 rounded-xl p-3">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-semibold text-slate-600">Display Qty</span>
                        <span className="font-mono text-sky-700 tabular-nums">
                          {formatCurrency(displayValue, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease display quantity for ${item.brand} ${item.model}`}
                          disabled={item.displayQty <= 0 || busyKey === `${item.id}:display`}
                          onClick={() => handleStepper(item, 'display', -1)}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-800"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                          {item.displayQty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase display quantity for ${item.brand} ${item.model}`}
                          disabled={busyKey === `${item.id}:display`}
                          onClick={() => handleStepper(item, 'display', 1)}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-800"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-xl p-3">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-semibold text-slate-600">Stock Qty</span>
                        <span className="font-mono text-blue-700 tabular-nums">
                          {formatCurrency(stockValue, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease stock quantity for ${item.brand} ${item.model}`}
                          disabled={item.stockQty <= 0 || busyKey === `${item.id}:stock`}
                          onClick={() => handleStepper(item, 'stock', -1)}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-800"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                          {item.stockQty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase stock quantity for ${item.brand} ${item.model}`}
                          disabled={busyKey === `${item.id}:stock`}
                          onClick={() => handleStepper(item, 'stock', 1)}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-800"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Combined Asset Value</span>
                    <span className="font-mono text-sm font-bold text-[#0B1E40] tabular-nums">
                      {formatCurrency(totalValue, currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit Item Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {editingItem ? 'Edit Appliance / Product' : 'Add Inventory Item'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingItem
                    ? 'Update item details. Use the +/- buttons in Inventory to change quantities.'
                    : 'Enter brand, model, category, initial quantities, and unit price.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="w-10 h-10 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveItem} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="item-brand" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Brand Name
                  </label>
                  <input
                    id="item-brand"
                    type="text"
                    required
                    maxLength={80}
                    value={form.brand}
                    onChange={(e) => setForm((f) => ({...f, brand: e.target.value}))}
                    placeholder="e.g. Samsung, LG, Condura"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>

                <div>
                  <label htmlFor="item-model" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Model Name
                  </label>
                  <input
                    id="item-model"
                    type="text"
                    required
                    maxLength={100}
                    value={form.model}
                    onChange={(e) => setForm((f) => ({...f, model: e.target.value}))}
                    placeholder="e.g. RT38CB6624"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="item-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    id="item-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({...f, category: e.target.value as InventoryCategory}))
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  >
                    {INVENTORY_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="item-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Unit Price ({currency})
                  </label>
                  <input
                    id="item-price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.unitPrice}
                    onChange={(e) => setForm((f) => ({...f, unitPrice: e.target.value}))}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>
              </div>

              {!editingItem && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="item-display-qty"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Initial Display Qty
                    </label>
                    <input
                      id="item-display-qty"
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={form.displayQty}
                      onChange={(e) => setForm((f) => ({...f, displayQty: e.target.value}))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="item-stock-qty"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Initial Stock Qty
                    </label>
                    <input
                      id="item-stock-qty"
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={form.stockQty}
                      onChange={(e) => setForm((f) => ({...f, stockQty: e.target.value}))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors min-h-[44px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] disabled:opacity-60 rounded-xl transition-colors min-h-[44px] cursor-pointer"
                >
                  {savingForm ? 'Saving...' : editingItem ? 'Save Changes' : 'Add to Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
