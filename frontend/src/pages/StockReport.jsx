import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Calendar,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  Layers,
  Archive,
} from 'lucide-react';
import { useReportsData } from './reports/useReportsData';
import ReportHeader from './reports/ReportHeader';
import { exportStockReportExcel } from '../utils/reportExcelExport';

const toLocalDateKey = (dateInput) => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTodayLocalDate = () => toLocalDateKey(new Date());

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getMonthBounds = (monthKey) => {
  if (!monthKey || !monthKey.includes('-')) return { start: '', end: '', label: '' };
  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const dt = new Date(year, month - 1, 1);
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
    label: dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  };
};

const formatDisplayDate = (dateKey) => {
  if (!dateKey || !dateKey.includes('-')) return dateKey;
  const [y, m, d] = dateKey.split('-');
  const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
  return dt.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
};

const StockReport = ({ currentUser }) => {
  const {
    isSuperAdmin,
    transactions,
    loading,
    colleges,
    selectedCollege,
    setSelectedCollege,
    selectedCollegeData,
    stockEntries,
    stockEntriesLoading,
    products,
    productsLoading,
    syncingInBackground,
    totalTransactionsCount,
    loadedTransactionsCount,
    fetchTransactions,
    fetchStockEntries,
    fetchProducts,
  } = useReportsData(currentUser, { autoFetchTransactions: true, autoFetchStock: true });

  const [activeSubTab, setActiveSubTab] = useState('daily'); // 'daily' | 'monthly'
  const [selectedDate, setSelectedDate] = useState(getTodayLocalDate);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyWithMovement, setOnlyWithMovement] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  useEffect(() => {
    fetchStockEntries({ force: false });
    fetchProducts('academic', '', { force: false });
    fetchTransactions({}, { force: false });
  }, [fetchStockEntries, fetchProducts, fetchTransactions]);

  const handleRefresh = useCallback(() => {
    fetchStockEntries({ force: true });
    fetchProducts('academic', '', { force: true });
    fetchTransactions({}, { force: true });
  }, [fetchStockEntries, fetchProducts, fetchTransactions]);

  const periodInfo = useMemo(() => {
    if (activeSubTab === 'daily') {
      const safeDate = selectedDate || getTodayLocalDate();
      return {
        start: safeDate,
        end: safeDate,
        label: formatDisplayDate(safeDate),
      };
    }
    const safeMonth = selectedMonth || getCurrentMonthKey();
    const bounds = getMonthBounds(safeMonth);
    return {
      start: bounds.start,
      end: bounds.end,
      label: bounds.label,
    };
  }, [activeSubTab, selectedDate, selectedMonth]);

  // Compute Opening Stock, Stock Inward, Sales Outward, and Closing Stock per single product
  const stockReportRows = useMemo(() => {
    const singleProducts = (products || [])
      .filter((p) => p && !p.isSet)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));

    const idToProductKey = new Map();
    const nameToProductKey = new Map();
    const productStats = new Map();

    singleProducts.forEach((p) => {
      const key = String(p._id || p.name);
      if (p._id) idToProductKey.set(String(p._id), key);
      if (p.name) nameToProductKey.set(p.name.trim().toLowerCase(), key);
      productStats.set(key, {
        id: key,
        name: p.name || 'Unnamed Product',
        currentStock: Number(p.stock) || 0,
        inwardPeriod: 0,
        outwardPeriod: 0,
        inwardAfter: 0,
        outwardAfter: 0,
      });
    });

    const resolveProductKey = (rawId, rawName) => {
      if (rawId) {
        const idStr = typeof rawId === 'object' ? String(rawId._id || '') : String(rawId);
        if (idStr && idToProductKey.has(idStr)) return idToProductKey.get(idStr);
      }
      if (rawName && typeof rawName === 'string') {
        const norm = rawName.trim().toLowerCase();
        if (nameToProductKey.has(norm)) return nameToProductKey.get(norm);
      }
      return null;
    };

    const { start, end } = periodInfo;

    const recordMovement = (key, dateKey, qty, direction) => {
      if (!key || !dateKey || !qty) return;
      const stat = productStats.get(key);
      if (!stat) return;

      if (dateKey >= start && dateKey <= end) {
        if (direction === 'in') stat.inwardPeriod += qty;
        else stat.outwardPeriod += qty;
      } else if (dateKey > end) {
        if (direction === 'in') stat.inwardAfter += qty;
        else stat.outwardAfter += qty;
      }
    };

    // 1. Stock Inward from StockEntry (already scoped to selectedCollege or Central)
    (stockEntries || []).forEach((entry) => {
      if (!entry) return;
      const qty = Number(entry.quantity) || 0;
      if (qty <= 0) return;
      const dateKey = toLocalDateKey(entry.invoiceDate || entry.createdAt);
      const key = resolveProductKey(entry.product, entry.product?.name);
      recordMovement(key, dateKey, qty, 'in');
    });

    // 2. Sales Outward & Transfers from Transactions
    (transactions || []).forEach((t) => {
      if (!t || !Array.isArray(t.items)) return;
      const isTransfer = t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer';
      const dateKey = toLocalDateKey(
        isTransfer && t.transferDate ? t.transferDate : (t.transactionDate || t.createdAt)
      );
      if (!dateKey) return;

      // For Central Warehouse: transfers are outward; for a specific College: transfers are inward
      const direction = isTransfer && selectedCollege ? 'in' : 'out';

      t.items.forEach((item) => {
        const setQty = Number(item.quantity) || 0;
        if (setQty <= 0) return;
        const setComponents = Array.isArray(item.setComponents) ? item.setComponents : [];
        const isSet = Boolean(item.isSet || setComponents.length > 0);

        if (isSet && setComponents.length > 0) {
          setComponents.forEach((comp) => {
            const compQty = (Number(comp.quantity) || 1) * setQty;
            const key = resolveProductKey(
              comp.productId || comp.product,
              comp.name || comp.productNameSnapshot
            );
            recordMovement(key, dateKey, compQty, direction);
          });
        } else {
          const key = resolveProductKey(item.productId || item.product, item.name);
          recordMovement(key, dateKey, setQty, direction);
        }
      });
    });

    return Array.from(productStats.values()).map((stat) => {
      const closingStock = stat.currentStock - stat.inwardAfter + stat.outwardAfter;
      const openingStock = closingStock - stat.inwardPeriod + stat.outwardPeriod;
      return {
        id: stat.id,
        name: stat.name,
        openingStock,
        inward: stat.inwardPeriod,
        outward: stat.outwardPeriod,
        closingStock,
        currentStock: stat.currentStock,
      };
    });
  }, [products, stockEntries, transactions, periodInfo, selectedCollege]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockReportRows.filter((row) => {
      if (onlyWithMovement && row.inward === 0 && row.outward === 0) return false;
      if (q && !row.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stockReportRows, searchQuery, onlyWithMovement]);

  const summaryTotals = useMemo(() => {
    return filteredRows.reduce(
      (acc, row) => {
        acc.opening += row.openingStock;
        acc.inward += row.inward;
        acc.outward += row.outward;
        acc.closing += row.closingStock;
        return acc;
      },
      { opening: 0, inward: 0, outward: 0, closing: 0 }
    );
  }, [filteredRows]);

  const handleDownloadExcel = async () => {
    if (filteredRows.length === 0) return;
    setExportingExcel(true);
    try {
      await exportStockReportExcel({
        rows: filteredRows,
        mode: activeSubTab,
        periodLabel: periodInfo.label,
        warehouseName: selectedCollegeData?.name || '',
      });
    } catch (err) {
      console.error('Failed to export stock report Excel:', err);
      alert('Failed to download Excel file. Please try again.');
    } finally {
      setExportingExcel(false);
    }
  };

  const isLoadingData = stockEntriesLoading || productsLoading || (loading && transactions.length === 0);

  return (
    <div className="min-h-screen bg-background text-text-main p-6">
      <div className="mx-auto space-y-6">
        <ReportHeader
          title="Stock Report"
          icon={Package}
          isSuperAdmin={isSuperAdmin}
          selectedCollege={selectedCollege}
          setSelectedCollege={setSelectedCollege}
          colleges={colleges}
          selectedCollegeData={selectedCollegeData}
          actionSlot={
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={filteredRows.length === 0 || exportingExcel || isLoadingData}
              className="flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-all shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              title="Download stock report as Excel"
            >
              {exportingExcel ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}
              <span>{exportingExcel ? 'Exporting...' : 'Download Excel'}</span>
            </button>
          }
        />

        {/* Live Syncing Progress Banner */}
        {syncingInBackground && (
          <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 border border-blue-200/80 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                <RefreshCw className="w-5 h-5 animate-spin" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-gray-900">Syncing Historical Stock Movements</h4>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-100 text-blue-800">
                    Live Progressive Sync
                  </span>
                </div>
                <p className="text-xs text-gray-600 mt-0.5">
                  Loaded <span className="font-semibold text-gray-800">{loadedTransactionsCount.toLocaleString()}</span> / {totalTransactionsCount.toLocaleString()} transactions for historical Opening & Closing Stock calculation
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Controls & Tabs Bar */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {activeSubTab === 'daily' ? (
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-blue-600" />
                <span className="text-sm font-semibold text-gray-700">Select Date:</span>
                <input
                  type="date"
                  value={selectedDate}
                  max={getTodayLocalDate()}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-blue-600" />
                <span className="text-sm font-semibold text-gray-700">Select Month:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  max={getCurrentMonthKey()}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            )}

            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
              {periodInfo.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoadingData || syncingInBackground}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-50"
              title="Refresh stock report data"
            >
              <RefreshCw size={14} className={isLoadingData || syncingInBackground ? 'animate-spin' : ''} />
              <span>{isLoadingData ? 'Loading...' : 'Refresh'}</span>
            </button>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveSubTab('daily')}
                className={`px-4 py-2 text-sm font-medium transition-colors rounded-md ${
                  activeSubTab === 'daily'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar size={16} />
                  <span>Daily</span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('monthly')}
                className={`px-4 py-2 text-sm font-medium transition-colors rounded-md ${
                  activeSubTab === 'monthly'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Layers size={16} />
                  <span>Month Wise</span>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-gradient-to-br from-slate-600 to-slate-700 rounded-xl shadow-lg p-5 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-200 mb-1">Opening Stock</p>
                <p className="text-2xl font-bold">{summaryTotals.opening.toLocaleString()}</p>
                <p className="text-xs text-slate-200 mt-1.5">{filteredRows.length} products</p>
              </div>
              <div className="w-11 h-11 bg-white/15 rounded-lg flex items-center justify-center">
                <Archive size={22} />
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-5 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-green-100 mb-1">Stock Inward</p>
                <p className="text-2xl font-bold">+{summaryTotals.inward.toLocaleString()}</p>
                <p className="text-xs text-green-100 mt-1.5">{periodInfo.label}</p>
              </div>
              <div className="w-11 h-11 bg-white/20 rounded-lg flex items-center justify-center">
                <ArrowDownLeft size={22} />
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-rose-500 to-rose-600 rounded-xl shadow-lg p-5 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-rose-100 mb-1">Sales Outward</p>
                <p className="text-2xl font-bold">-{summaryTotals.outward.toLocaleString()}</p>
                <p className="text-xs text-rose-100 mt-1.5">{periodInfo.label}</p>
              </div>
              <div className="w-11 h-11 bg-white/20 rounded-lg flex items-center justify-center">
                <ArrowUpRight size={22} />
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-lg p-5 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-blue-100 mb-1">Closing Stock</p>
                <p className="text-2xl font-bold">{summaryTotals.closing.toLocaleString()}</p>
                <p className="text-xs text-blue-100 mt-1.5">End of {activeSubTab === 'daily' ? 'day' : 'month'}</p>
              </div>
              <div className="w-11 h-11 bg-white/20 rounded-lg flex items-center justify-center">
                <Package size={22} />
              </div>
            </div>
          </div>
        </div>

        {/* Stock Ledger Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {activeSubTab === 'daily' ? 'Daily Stock Register' : 'Monthly Stock Register'}
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Opening Stock + Stock Inward - Sales Outward = Closing Stock ({periodInfo.label})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  placeholder="Search product..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer select-none bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                <input
                  type="checkbox"
                  checked={onlyWithMovement}
                  onChange={(e) => setOnlyWithMovement(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Only items with movement</span>
              </label>
            </div>
          </div>

          {isLoadingData ? (
            <div className="text-center py-12">
              <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
              <p className="text-gray-600 text-sm">Loading stock report...</p>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="text-center py-12 bg-gray-50">
              <Package className="w-14 h-14 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 text-sm">No matching products found for this period.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0 z-10 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200 w-16">
                      S.No
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200 min-w-[260px]">
                      Product Name
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200">
                      Opening Stock
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-green-700 uppercase tracking-wider border-r border-gray-200">
                      Stock Inward
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-rose-700 uppercase tracking-wider border-r border-gray-200">
                      Sales Outward
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-900 uppercase tracking-wider bg-gray-100 border-r border-gray-200">
                      Closing Stock
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-blue-700 uppercase tracking-wider bg-blue-50/70">
                      Current Live Stock
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredRows.map((row, index) => {
                    const isEven = index % 2 === 0;
                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-blue-50/50 transition-colors ${isEven ? 'bg-white' : 'bg-gray-50/40'}`}
                      >
                        <td className="px-4 py-3 text-center text-gray-600 font-medium border-r border-gray-200">
                          {index + 1}
                        </td>
                        <td className="px-4 py-3 text-gray-900 font-medium border-r border-gray-200">
                          {row.name}
                        </td>
                        <td className="px-4 py-3 text-center font-medium text-gray-800 border-r border-gray-200">
                          {row.openingStock.toLocaleString()}
                        </td>
                        <td className={`px-4 py-3 text-center font-semibold border-r border-gray-200 ${row.inward > 0 ? 'text-green-700' : 'text-gray-400'}`}>
                          {row.inward > 0 ? `+${row.inward.toLocaleString()}` : '-'}
                        </td>
                        <td className={`px-4 py-3 text-center font-semibold border-r border-gray-200 ${row.outward > 0 ? 'text-rose-700' : 'text-gray-400'}`}>
                          {row.outward > 0 ? `-${row.outward.toLocaleString()}` : '-'}
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-gray-900 bg-gray-100/70 border-r border-gray-200">
                          {row.closingStock.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-center font-medium text-blue-700 bg-blue-50/40">
                          {row.currentStock.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-gray-100 font-bold border-t-2 border-gray-300">
                    <td colSpan={2} className="px-4 py-3 text-gray-900 border-r border-gray-300">
                      GRAND TOTAL
                    </td>
                    <td className="px-4 py-3 text-center text-gray-900 border-r border-gray-300">
                      {summaryTotals.opening.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center text-green-700 border-r border-gray-300">
                      +{summaryTotals.inward.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center text-rose-700 border-r border-gray-300">
                      -{summaryTotals.outward.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center text-gray-900 bg-blue-100 border-r border-gray-300">
                      {summaryTotals.closing.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center text-blue-800 bg-blue-100">
                      {filteredRows.reduce((s, r) => s + r.currentStock, 0).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StockReport;
