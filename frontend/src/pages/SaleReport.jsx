import { useState, useEffect, useMemo, useCallback } from 'react';
import { FileText, Calendar, Download, Loader2, RefreshCw, Package, Receipt, DollarSign, X } from 'lucide-react';
import { exportMonthlySaleReportExcel, exportDailyBreakdownReportExcel } from '../utils/reportExcelExport';
import { useReportsData, formatCurrency } from './reports/useReportsData';
import ReportHeader from './reports/ReportHeader';

const getMonthDateRange = (monthKey) => {
  if (!monthKey) return { start: '', end: '' };
  const [yearStr, monthStr] = monthKey.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const start = `${monthKey}-01`;
  const end = `${monthKey}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
};

const formatOptionDate = (isoDateStr) => {
  if (!isoDateStr) return '';
  const [y, m, d] = isoDateStr.split('-');
  const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
  return date.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
};

const getCoveredMonthsLabel = (startStr, endStr, fallbackMonthName) => {
  if (!startStr && !endStr) return fallbackMonthName || '';
  if (startStr && endStr) {
    const startM = startStr.substring(0, 7);
    const endM = endStr.substring(0, 7);
    if (startM === endM) {
      const [y, m] = startM.split('-');
      const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    const [y1, m1] = startM.split('-');
    const [y2, m2] = endM.split('-');
    const dt1 = new Date(parseInt(y1, 10), parseInt(m1, 10) - 1, 1);
    const dt2 = new Date(parseInt(y2, 10), parseInt(m2, 10) - 1, 1);
    const name1 = dt1.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const name2 = dt2.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    return `${name1} - ${name2}`;
  }
  if (startStr) {
    const [y, m] = startStr.substring(0, 7).split('-');
    const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    return `From ${dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
  }
  if (endStr) {
    const [y, m] = endStr.substring(0, 7).split('-');
    const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    return `Up to ${dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
  }
  return fallbackMonthName || '';
};

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getPeriodDateRange = (period, customStart, customEnd) => {
  if (period === 'all') {
    return { startDate: '', endDate: '' };
  }
  if (period === 'custom') {
    return { startDate: customStart || '', endDate: customEnd || '' };
  }
  const monthsCount = parseInt(period, 10) || 3;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (monthsCount - 1), 1);
  const year = start.getFullYear();
  const month = String(start.getMonth() + 1).padStart(2, '0');
  return { startDate: `${year}-${month}-01`, endDate: '' };
};

const SaleReport = ({ currentUser }) => {
  const {
    isSuperAdmin,
    transactions,
    loading,
    colleges,
    selectedCollege,
    setSelectedCollege,
    selectedCollegeData,
    academicCourses,
    courseOptions,
    receiptSettings,
    vendors,
    products,
    academicKits,
    productsLoading,
    availableCategories,
    allTransactionsLoaded,
    syncingInBackground,
    totalTransactionsCount,
    loadedTransactionsCount,
    fetchTransactions,
    fetchProducts,
    fetchAcademicKits,
    getReportDate,
    getItemPaymentSplit,
    calculateDayEndSales,
  } = useReportsData(currentUser, { autoFetchTransactions: false, autoFetchStock: false });

  const [salePeriod, setSalePeriod] = useState('3');
  const [customPeriodStartDate, setCustomPeriodStartDate] = useState('');
  const [customPeriodEndDate, setCustomPeriodEndDate] = useState('');
  const [selectedMonthForDaily, setSelectedMonthForDaily] = useState(null);
  const [dailyStartDate, setDailyStartDate] = useState('');
  const [dailyEndDate, setDailyEndDate] = useState('');
  const dailyPaymentFilter = 'all';
  const [monthlyReportSubTab, setMonthlyReportSubTab] = useState('monthly-sale');
  const [exportingExcel, setExportingExcel] = useState(false);

  const activeTab = 'monthly';

  const activePeriodRange = useMemo(
    () => getPeriodDateRange(salePeriod, customPeriodStartDate, customPeriodEndDate),
    [salePeriod, customPeriodStartDate, customPeriodEndDate]
  );

  const periodSubtitle = useMemo(() => {
    if (salePeriod === 'all') return 'All time';
    if (salePeriod === 'custom') {
      if (customPeriodStartDate && customPeriodEndDate) {
        return `${customPeriodStartDate} to ${customPeriodEndDate}`;
      }
      if (customPeriodStartDate) return `From ${customPeriodStartDate}`;
      if (customPeriodEndDate) return `Up to ${customPeriodEndDate}`;
      return 'Custom date range';
    }
    return `Last ${salePeriod} months`;
  }, [salePeriod, customPeriodStartDate, customPeriodEndDate]);

  useEffect(() => {
    fetchProducts('academic', '', { force: false });
  }, [fetchProducts]);

  useEffect(() => {
    if (salePeriod === 'custom' && !customPeriodStartDate && !customPeriodEndDate) {
      return;
    }
    fetchTransactions(activePeriodRange, { force: false });
  }, [salePeriod, customPeriodStartDate, customPeriodEndDate, activePeriodRange, selectedCollege, fetchTransactions]);

  const periodFilteredTransactions = useMemo(() => {
    const { startDate, endDate } = activePeriodRange;
    if (!startDate && !endDate) return transactions || [];
    const startBound = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const endBound = endDate ? new Date(`${endDate}T23:59:59.999`) : null;

    return (transactions || []).filter((t) => {
      const d = getReportDate(t);
      if (Number.isNaN(d.getTime())) return false;
      if (startBound && d < startBound) return false;
      if (endBound && d > endBound) return false;
      return true;
    });
  }, [transactions, activePeriodRange, getReportDate]);

  const studentTransactions = useMemo(() => {
    return periodFilteredTransactions.filter(t => !t.transactionType || t.transactionType === 'student' || t.transactionType === 'employee');
  }, [periodFilteredTransactions]);

  const revenueEligibleTransactions = useMemo(() => {
    return periodFilteredTransactions.filter(t => {
      if (t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer') {
        return t.isPaid === true;
      }
      return !t.transactionType || t.transactionType === 'student' || t.transactionType === 'employee';
    });
  }, [periodFilteredTransactions]);

  const monthlyStats = useMemo(() => {
    const revenueTransactions = revenueEligibleTransactions;
    const monthMap = new Map();

    revenueTransactions.forEach(transaction => {
      const date = getReportDate(transaction);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monthName = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const dayKey = date.toISOString().split('T')[0];
      const dayName = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          month: monthName,
          monthKey,
          transactions: [],
          totalAmount: 0,
          paidAmount: 0,
          unpaidAmount: 0,
          paidCount: 0,
          unpaidCount: 0,
          itemsSold: [],
          dayWiseBreakdown: new Map(),
        });
      }

      const monthData = monthMap.get(monthKey);
      monthData.transactions.push(transaction);

      const isTransfer = transaction.transactionType === 'college_transfer' || transaction.transactionType === 'branch_transfer';

      // Only add to main revenue if it's not a transfer
      if (!isTransfer) {
        monthData.totalAmount += transaction.totalAmount || 0;
        if (transaction.isPaid) {
          monthData.paidAmount += transaction.totalAmount || 0;
          monthData.paidCount++;
        } else {
          monthData.unpaidAmount += transaction.totalAmount || 0;
          monthData.unpaidCount++;
        }
      }

      // Calculate day-wise breakdown for this month
      if (!monthData.dayWiseBreakdown.has(dayKey)) {
        monthData.dayWiseBreakdown.set(dayKey, {
          date: dayKey,
          dayName,
          transactions: [],
          totalAmount: 0,
          paidAmount: 0,
          unpaidAmount: 0,
          paidCount: 0,
          unpaidCount: 0,
          itemsSold: [],
        });
      }
      const dayData = monthData.dayWiseBreakdown.get(dayKey);
      dayData.transactions.push(transaction);

      // Only add to daily revenue if it's not a transfer
      if (!isTransfer) {
        dayData.totalAmount += transaction.totalAmount || 0;
        if (transaction.isPaid) {
          dayData.paidAmount += transaction.totalAmount || 0;
          dayData.paidCount++;
        } else {
          dayData.unpaidAmount += transaction.totalAmount || 0;
          dayData.unpaidCount++;
        }
      }

      // Calculate items sold for this day
      if (transaction.items && Array.isArray(transaction.items)) {
        transaction.items.forEach(item => {
          const setQuantity = Number(item.quantity) || 0;
          const setComponents = Array.isArray(item.setComponents) ? item.setComponents : [];
          const isSet = item.isSet || setComponents.length > 0;

          if (isSet && setComponents.length > 0) {
            // If it's a set, expand into component items
            setComponents.forEach(component => {
              const componentName = component.name || component.productNameSnapshot || 'N/A';
              const componentQty = Number(component.quantity) || 1;
              const totalQuantity = componentQty * setQuantity;

              const { cashQty, onlineQty } = getItemPaymentSplit(transaction, totalQuantity);

              const existingItem = dayData.itemsSold.find(i => i.name === componentName);
              if (existingItem) {
                existingItem.quantity += totalQuantity;
                existingItem.cashQty = (existingItem.cashQty || 0) + cashQty;
                existingItem.onlineQty = (existingItem.onlineQty || 0) + onlineQty;
              } else {
                dayData.itemsSold.push({ name: componentName, quantity: totalQuantity, cashQty, onlineQty });
              }
            });
          } else {
            // Regular item (not a set)
            const itemName = item.name || 'N/A';
            const quantity = setQuantity;

            const { cashQty, onlineQty } = getItemPaymentSplit(transaction, quantity);

            const existingItem = dayData.itemsSold.find(i => i.name === itemName);
            if (existingItem) {
              existingItem.quantity += quantity;
              existingItem.cashQty = (existingItem.cashQty || 0) + cashQty;
              existingItem.onlineQty = (existingItem.onlineQty || 0) + onlineQty;
            } else {
              dayData.itemsSold.push({ name: itemName, quantity, cashQty, onlineQty });
            }
          }
        });
      }

      // Calculate items sold for this transaction
      if (transaction.items && Array.isArray(transaction.items)) {
        transaction.items.forEach(item => {
          const setQuantity = Number(item.quantity) || 0;
          const setComponents = Array.isArray(item.setComponents) ? item.setComponents : [];
          const isSet = item.isSet || setComponents.length > 0;

          if (isSet && setComponents.length > 0) {
            // If it's a set, expand into component items
            setComponents.forEach(component => {
              const componentName = component.name || component.productNameSnapshot || 'N/A';
              const componentQty = Number(component.quantity) || 1;
              const totalQuantity = componentQty * setQuantity;

              const existingItem = monthData.itemsSold.find(i => i.name === componentName);
              if (existingItem) {
                existingItem.quantity += totalQuantity;
              } else {
                monthData.itemsSold.push({ name: componentName, quantity: totalQuantity });
              }
            });
          } else {
            // Regular item (not a set)
            const itemName = item.name || 'N/A';
            const quantity = setQuantity;

            const existingItem = monthData.itemsSold.find(i => i.name === itemName);
            if (existingItem) {
              existingItem.quantity += quantity;
            } else {
              monthData.itemsSold.push({ name: itemName, quantity });
            }
          }
        });
      }
    });

    // Sort items sold by quantity for each month and convert dayWiseBreakdown Map to Array
    monthMap.forEach(monthData => {
      monthData.itemsSold.sort((a, b) => b.quantity - a.quantity);
      const dayWiseArray = Array.from(monthData.dayWiseBreakdown.values())
        .sort((a, b) => b.date.localeCompare(a.date));
      // Sort items sold for each day
      dayWiseArray.forEach(day => {
        day.itemsSold.sort((a, b) => b.quantity - a.quantity);
      });
      monthData.dayWiseBreakdown = dayWiseArray;
    });

    return Array.from(monthMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [revenueEligibleTransactions, getReportDate, getItemPaymentSplit]);

  const handleMonthChange = useCallback((newMonthKey) => {
    setSelectedMonthForDaily(newMonthKey || null);
    if (!newMonthKey) {
      setDailyStartDate('');
      setDailyEndDate('');
    } else if (newMonthKey === 'custom') {
      // Keep existing date range if set, otherwise leave open for user selection
    } else {
      const range = getMonthDateRange(newMonthKey);
      setDailyStartDate(range.start);
      setDailyEndDate(range.end);
    }
  }, []);

  const handleResetDailyDateRange = useCallback(() => {
    if (selectedMonthForDaily && selectedMonthForDaily !== 'custom') {
      const range = getMonthDateRange(selectedMonthForDaily);
      setDailyStartDate(range.start);
      setDailyEndDate(range.end);
    } else if (monthlyStats.length > 0) {
      const currentMonthKey = getCurrentMonthKey();
      const currentMonthExists = monthlyStats.some(m => m.monthKey === currentMonthKey);
      const targetMonth = currentMonthExists ? currentMonthKey : monthlyStats[0].monthKey;
      setSelectedMonthForDaily(targetMonth);
      const range = getMonthDateRange(targetMonth);
      setDailyStartDate(range.start);
      setDailyEndDate(range.end);
    } else {
      setDailyStartDate('');
      setDailyEndDate('');
    }
  }, [selectedMonthForDaily, monthlyStats]);

  const activeMonthDropdownValue = useMemo(() => {
    if (selectedMonthForDaily === 'custom') return 'custom';
    if (dailyStartDate && dailyEndDate) {
      const startM = dailyStartDate.substring(0, 7);
      const endM = dailyEndDate.substring(0, 7);
      if (startM !== endM) {
        return 'custom';
      }
      return startM;
    }
    return selectedMonthForDaily || '';
  }, [selectedMonthForDaily, dailyStartDate, dailyEndDate]);

  const isCustomDailyRangeActive = useMemo(() => {
    if (!selectedMonthForDaily) return Boolean(dailyStartDate || dailyEndDate);
    if (selectedMonthForDaily === 'custom') return Boolean(dailyStartDate || dailyEndDate);
    const range = getMonthDateRange(selectedMonthForDaily);
    return Boolean((dailyStartDate && dailyStartDate !== range.start) || (dailyEndDate && dailyEndDate !== range.end));
  }, [selectedMonthForDaily, dailyStartDate, dailyEndDate]);

  // Set default to current month when switching to daily breakdown sub-tab or when monthlyStats is available
  useEffect(() => {
    if (activeTab === 'monthly' && monthlyReportSubTab === 'daily-breakdown' && monthlyStats.length > 0) {
      // Only set default if no month is currently selected or if the selected month is invalid
      if (!selectedMonthForDaily || !monthlyStats.some(m => m.monthKey === selectedMonthForDaily)) {
        const currentMonthKey = getCurrentMonthKey();
        // Check if current month exists in monthlyStats
        const currentMonthExists = monthlyStats.some(m => m.monthKey === currentMonthKey);

        if (currentMonthExists) {
          // If current month exists, set it
          handleMonthChange(currentMonthKey);
        } else {
          // If current month doesn't exist, select the most recent month
          const mostRecentMonth = monthlyStats[0]; // monthlyStats is sorted by most recent first
          if (mostRecentMonth) {
            handleMonthChange(mostRecentMonth.monthKey);
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, monthlyReportSubTab, monthlyStats]);

  // Enhanced Monthly Sales Report - Comprehensive table with all items and months
  const comprehensiveMonthlyReport = useMemo(() => {
    const allTransactions = revenueEligibleTransactions;
    const itemMonthMap = new Map(); // itemName -> { monthKey -> quantity }
    const allMonthsSet = new Set();
    const monthlyRevenue = new Map();
    const monthlyTransferRevenue = new Map(); // Track transfers separately
    const monthlyTotals = new Map();
    const itemMonthlySales = new Map();

    // Process all transactions
    allTransactions.forEach((transaction) => {
      const transDate = getReportDate(transaction);
      // Ensure transDate is a Date object if getReportDate returns a string or similar
      const d = transDate instanceof Date ? transDate : new Date(transDate);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      allMonthsSet.add(monthKey);

      const isTransfer = transaction.transactionType === 'branch_transfer' || transaction.transactionType === 'college_transfer';

      // Items Breakdown (All transactions that have items)
      if (transaction.items && Array.isArray(transaction.items)) {
        const salesData = calculateDayEndSales([transaction]);
        salesData.itemsSold.forEach((item) => {
          if (!itemMonthMap.has(item.name)) {
            itemMonthMap.set(item.name, new Map());
          }
          const monthMap = itemMonthMap.get(item.name);
          const currentQty = monthMap.get(monthKey) || 0;
          monthMap.set(monthKey, currentQty + item.quantity);

          // Item Monthly Sales
          if (!itemMonthlySales.has(item.name)) {
            itemMonthlySales.set(item.name, new Map());
          }
          const itemSalesMap = itemMonthlySales.get(item.name);
          const currentItemQty = itemSalesMap.get(monthKey) || 0;
          itemSalesMap.set(monthKey, currentItemQty + item.quantity);
        });
      }

      // Revenue Breakdown (Only paid transactions)
      if (transaction.isPaid && transaction.totalAmount) {
        if (isTransfer) {
          // Paid transfers go to a separate pool
          const currentTransferRev = monthlyTransferRevenue.get(monthKey) || 0;
          monthlyTransferRevenue.set(monthKey, currentTransferRev + transaction.totalAmount);
        } else {
          // Regular sales (student/employee) go to monthly income
          const currentRev = monthlyRevenue.get(monthKey) || 0;
          monthlyRevenue.set(monthKey, currentRev + transaction.totalAmount);
        }
      }
    });

    // Convert to sorted arrays
    const sortedMonths = Array.from(allMonthsSet).sort((a, b) => a.localeCompare(b));
    const sortedItems = Array.from(itemMonthMap.keys()).sort();

    // Calculate monthly totals (quantities)
    sortedMonths.forEach(monthKey => {
      let total = 0;
      itemMonthlySales.forEach((salesMap) => {
        total += salesMap.get(monthKey) || 0;
      });
      monthlyTotals.set(monthKey, total);
    });

    // Format month names
    const monthNames = sortedMonths.map(monthKey => {
      const [year, month] = monthKey.split('-');
      const date = new Date(parseInt(year), parseInt(month) - 1, 1);
      return {
        key: monthKey,
        name: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        fullName: date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      };
    });

    return {
      months: monthNames,
      items: sortedItems,
      itemMonthlySales,
      monthlyRevenue,
      monthlyTransferRevenue,
      monthlyTotals,
    };
  }, [revenueEligibleTransactions, getReportDate, calculateDayEndSales]);

  // Get product price for an item name
  const getProductPrice = useCallback((itemName) => {
    if (!itemName || !products.length) return 0;
    const product = products.find(p =>
      p.name && p.name.toLowerCase().trim() === itemName.toLowerCase().trim()
    );
    return product ? (product.price || 0) : 0;
  }, [products]);

  // Get product group for an item name
  const getProductGroup = useCallback((itemName) => {
    if (!itemName || !products.length) return '';
    const product = products.find(p =>
      p.name && p.name.toLowerCase().trim() === itemName.toLowerCase().trim()
    );
    return product?.group ? product.group.trim() : '';
  }, [products]);

  // Calculate daily breakdown with items as rows and days as columns for selected month or date range
  const dailyBreakdownReport = useMemo(() => {
    if (!selectedMonthForDaily && !dailyStartDate && !dailyEndDate) return null;

    const selectedMonth = monthlyStats.find(m => m.monthKey === selectedMonthForDaily);

    // Determine if date range spans across months or is custom
    const isCrossMonth = Boolean(
      selectedMonthForDaily === 'custom' ||
      (dailyStartDate && dailyEndDate && dailyStartDate.substring(0, 7) !== dailyEndDate.substring(0, 7)) ||
      (dailyStartDate && selectedMonthForDaily && selectedMonthForDaily !== 'custom' && !dailyStartDate.startsWith(selectedMonthForDaily)) ||
      (dailyEndDate && selectedMonthForDaily && selectedMonthForDaily !== 'custom' && !dailyEndDate.startsWith(selectedMonthForDaily))
    );

    let candidateDays = [];
    if (!isCrossMonth && selectedMonth?.dayWiseBreakdown) {
      candidateDays = selectedMonth.dayWiseBreakdown;
    } else {
      candidateDays = monthlyStats.flatMap(m => m.dayWiseBreakdown || []);
    }

    if (candidateDays.length === 0) {
      return null;
    }

    const filteredDayWiseBreakdown = candidateDays.filter(day => {
      if (dailyStartDate && day.date < dailyStartDate) return false;
      if (dailyEndDate && day.date > dailyEndDate) return false;
      return true;
    });

    if (filteredDayWiseBreakdown.length === 0) {
      return null;
    }

    const allDays = new Set();
    const itemDailySales = new Map(); // itemName -> { dayKey -> quantity }
    const itemDailySalesCash = new Map(); // itemName -> { dayKey -> cashQty }
    const itemDailySalesOnline = new Map(); // itemName -> { dayKey -> onlineQty }
    const allItems = new Set();
    const dailyRevenue = new Map(); // dayKey -> revenue (includes student + paid college/branch transfers)
    const dailyTransferRevenue = new Map(); // dayKey -> revenue from college/branch transfers only (for table row)

    filteredDayWiseBreakdown.forEach(day => {
      const dayKey = day.date; // Format: YYYY-MM-DD
      allDays.add(dayKey);
      const txs = day.transactions || [];

      let transferRev = 0;
      if (dailyPaymentFilter === 'all') {
        transferRev = txs
          .filter(t => t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer')
          .reduce((sum, t) => sum + (t.totalAmount || 0), 0);
      }
      dailyTransferRevenue.set(dayKey, transferRev);

      // Process items sold on this day
      if (day.itemsSold && Array.isArray(day.itemsSold)) {
        day.itemsSold.forEach(item => {
          const itemName = item.name || 'N/A';
          const quantity = Number(item.quantity) || 0;
          const cashQty = Number(item.cashQty) || 0;
          const onlineQty = Number(item.onlineQty) || 0;

          allItems.add(itemName);
          
          if (!itemDailySales.has(itemName)) {
            itemDailySales.set(itemName, new Map());
          }
          itemDailySales.get(itemName).set(dayKey, quantity);

          if (!itemDailySalesCash.has(itemName)) {
            itemDailySalesCash.set(itemName, new Map());
          }
          itemDailySalesCash.get(itemName).set(dayKey, cashQty);

          if (!itemDailySalesOnline.has(itemName)) {
            itemDailySalesOnline.set(itemName, new Map());
          }
          itemDailySalesOnline.get(itemName).set(dayKey, onlineQty);
        });
      }
    });

    // Convert to sorted arrays (sort items by Group first, ungrouped last, then by Item Name)
    const sortedDays = Array.from(allDays).sort((a, b) => a.localeCompare(b));
    const sortedItems = Array.from(allItems).sort((a, b) => {
      const gA = (getProductGroup(a) || '').trim();
      const gB = (getProductGroup(b) || '').trim();
      if (!gA && gB) return 1;
      if (gA && !gB) return -1;
      const gCmp = gA.localeCompare(gB, undefined, { sensitivity: 'base' });
      if (gCmp !== 0) return gCmp;
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    });

    // Format day names
    const dayNames = sortedDays.map(dayKey => {
      const date = new Date(dayKey);
      const dayNumber = date.getDate();
      const monthName = date.toLocaleDateString('en-US', { month: 'short' });
      return {
        key: dayKey,
        name: `${dayNumber}-${monthName}`,
        fullDate: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      };
    });

    // Calculate daily totals (total items sold per day)
    const dailyTotals = new Map();
    const dailyTotalsCash = new Map();
    const dailyTotalsOnline = new Map();

    sortedDays.forEach(dayKey => {
      let total = 0;
      let cashTotal = 0;
      let onlineTotal = 0;

      itemDailySales.forEach((salesMap) => {
        total += salesMap.get(dayKey) || 0;
      });
      itemDailySalesCash.forEach((salesMap) => {
        cashTotal += salesMap.get(dayKey) || 0;
      });
      itemDailySalesOnline.forEach((salesMap) => {
        onlineTotal += salesMap.get(dayKey) || 0;
      });

      let dayIncomeAmount = 0;
      itemDailySales.forEach((salesMap, itemName) => {
        const qty = salesMap.get(dayKey) || 0;
        if (qty > 0) {
          dayIncomeAmount += qty * (getProductPrice(itemName) || 0);
        }
      });

      dailyTotals.set(dayKey, total);
      dailyTotalsCash.set(dayKey, cashTotal);
      dailyTotalsOnline.set(dayKey, onlineTotal);
      dailyRevenue.set(dayKey, dayIncomeAmount);
    });

    const formatDisplayDate = (dStr) => {
      if (!dStr) return '';
      const [y, m, d] = dStr.split('-');
      const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
      return dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    let dateRangeText = null;
    if (dailyStartDate && dailyEndDate) {
      dateRangeText = `${formatDisplayDate(dailyStartDate)} to ${formatDisplayDate(dailyEndDate)}`;
    } else if (dailyStartDate) {
      dateRangeText = `From ${formatDisplayDate(dailyStartDate)}`;
    } else if (dailyEndDate) {
      dateRangeText = `Up to ${formatDisplayDate(dailyEndDate)}`;
    }

    return {
      items: sortedItems,
      days: dayNames,
      itemDailySales: itemDailySales,
      itemDailySalesCash: itemDailySalesCash,
      itemDailySalesOnline: itemDailySalesOnline,
      dailyTotals: dailyTotals,
      dailyTotalsCash: dailyTotalsCash,
      dailyTotalsOnline: dailyTotalsOnline,
      dailyRevenue: dailyRevenue,
      dailyTransferRevenue: dailyTransferRevenue,
      monthName: getCoveredMonthsLabel(
        dailyStartDate,
        dailyEndDate,
        selectedMonth?.month || 'Selected Period'
      ),
      dateRangeText,
    };
  }, [selectedMonthForDaily, monthlyStats, dailyPaymentFilter, dailyStartDate, dailyEndDate, getProductGroup, getProductPrice]);

  const warehouseName = selectedCollegeData?.name || '';

  const handleDownloadMonthlySaleExcel = async () => {
    if (comprehensiveMonthlyReport.items.length === 0) return;
    setExportingExcel(true);
    try {
      await exportMonthlySaleReportExcel({
        report: comprehensiveMonthlyReport,
        formatCurrency,
        getProductPrice,
        warehouseName,
      });
    } catch (error) {
      console.error('Failed to export monthly sale report:', error);
      alert('Failed to download Excel file. Please try again.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadReportExcel = async () => {
    if (monthlyReportSubTab === 'monthly-sale') {
      handleDownloadMonthlySaleExcel();
      return;
    }
    if (!dailyBreakdownReport || dailyBreakdownReport.items.length === 0) {
      alert('Please select a month with daily data to download.');
      return;
    }
    setExportingExcel(true);
    try {
      await exportDailyBreakdownReportExcel({
        report: dailyBreakdownReport,
        formatCurrency,
        getProductPrice,
        getProductGroup,
        warehouseName,
        paymentFilter: dailyPaymentFilter,
        withCounts: false,
      });
    } catch (error) {
      console.error('Failed to export daily breakdown report:', error);
      alert('Failed to download Excel file. Please try again.');
    } finally {
      setExportingExcel(false);
    }
  };

  const canDownloadReportExcel =
    monthlyReportSubTab === 'monthly-sale'
      ? comprehensiveMonthlyReport.items.length > 0
      : Boolean(dailyBreakdownReport && dailyBreakdownReport.items.length > 0);

  return (
    <div className="min-h-screen bg-background text-text-main p-6">
      <div className="mx-auto">
        <ReportHeader
          title="Sale Report"
          icon={FileText}
          isSuperAdmin={isSuperAdmin}
          selectedCollege={selectedCollege}
          setSelectedCollege={setSelectedCollege}
          colleges={colleges}
          selectedCollegeData={selectedCollegeData}
          actionSlot={
            <button
              type="button"
              onClick={handleDownloadReportExcel}
              disabled={!canDownloadReportExcel || exportingExcel}
              className="flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-all shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              title={
                monthlyReportSubTab === 'monthly-sale'
                  ? 'Download monthly sale report as Excel'
                  : 'Download daily breakdown report as Excel'
              }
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

        <div className="space-y-6">
            <div className="space-y-6">
              {/* Live Syncing Progress Banner (Monthly View) */}
              {syncingInBackground && (
                <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 border border-blue-200/80 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm animate-fadeIn">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                      <RefreshCw className="w-5 h-5 animate-spin" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-semibold text-gray-900">Updating Monthly Calculations</h4>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-100 text-blue-800">
                          Live Progressive Sync
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5">
                        Compiling report from <span className="font-semibold text-gray-800">{loadedTransactionsCount.toLocaleString()}</span> transactions • Streaming older records ({loadedTransactionsCount.toLocaleString()} / {totalTransactionsCount.toLocaleString()})
                      </p>
                    </div>
                  </div>
                  <div className="w-full sm:w-56 flex flex-col gap-1.5 items-end">
                    <div className="w-full bg-blue-200/70 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-blue-600 h-2.5 rounded-full transition-all duration-300 ease-out"
                        style={{ width: `${Math.min(100, Math.max(5, Math.round((loadedTransactionsCount / (totalTransactionsCount || 1)) * 100)))}%` }}
                      />
                    </div>
                    <div className="w-full flex justify-between text-[11px] text-gray-500 font-medium">
                      <span>{Math.min(100, Math.round((loadedTransactionsCount / (totalTransactionsCount || 1)) * 100))}% loaded</span>
                      <span>{totalTransactionsCount.toLocaleString()} total</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Period Filter Bar */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                    <Calendar size={16} className="text-blue-600" />
                    <span>Report Period:</span>
                  </div>
                  <select
                    value={salePeriod}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSalePeriod(val);
                      if (val !== 'custom') {
                        setCustomPeriodStartDate('');
                        setCustomPeriodEndDate('');
                      }
                    }}
                    className="px-3.5 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-sm font-medium text-gray-800"
                  >
                    <option value="3">Last 3 Months</option>
                    <option value="4">Last 4 Months</option>
                    <option value="5">Last 5 Months</option>
                    <option value="6">Last 6 Months</option>
                    <option value="all">All Months</option>
                    <option value="custom">Custom Date Range</option>
                  </select>

                  {salePeriod === 'custom' && (
                    <div className="flex flex-wrap items-center gap-2 bg-gray-50 border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-medium text-gray-700">
                      <span className="text-gray-500">From:</span>
                      <input
                        type="date"
                        value={customPeriodStartDate}
                        max={customPeriodEndDate || undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomPeriodStartDate(val);
                          if (customPeriodEndDate && val > customPeriodEndDate) {
                            setCustomPeriodEndDate(val);
                          }
                        }}
                        className="border border-gray-300 rounded px-2 py-1 text-xs bg-white text-gray-800 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                      />
                      <span className="text-gray-400">to</span>
                      <input
                        type="date"
                        value={customPeriodEndDate}
                        min={customPeriodStartDate || undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomPeriodEndDate(val);
                          if (customPeriodStartDate && val < customPeriodStartDate) {
                            setCustomPeriodStartDate(val);
                          }
                        }}
                        className="border border-gray-300 rounded px-2 py-1 text-xs bg-white text-gray-800 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                      />
                      {(customPeriodStartDate || customPeriodEndDate) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSalePeriod('3');
                            setCustomPeriodStartDate('');
                            setCustomPeriodEndDate('');
                          }}
                          className="p-1 text-gray-400 hover:text-red-500 rounded transition-colors"
                          title="Reset to Last 3 Months"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  )}

                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                    {periodSubtitle}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fetchTransactions(activePeriodRange, { force: true })}
                    disabled={loading || syncingInBackground}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-50"
                    title="Refresh sale report data"
                  >
                    <RefreshCw size={14} className={loading || syncingInBackground ? 'animate-spin' : ''} />
                    <span>{loading ? 'Loading...' : 'Refresh'}</span>
                  </button>
                  <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg">
                    <button
                      onClick={() => setMonthlyReportSubTab('monthly-sale')}
                      className={`px-4 py-2 text-sm font-medium transition-colors rounded-md ${monthlyReportSubTab === 'monthly-sale'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <FileText size={16} />
                        <span>Monthly Sale</span>
                      </div>
                    </button>
                    <button
                      onClick={() => {
                        setMonthlyReportSubTab('daily-breakdown');
                        if (monthlyStats.length > 0) {
                          const currentMonthKey = getCurrentMonthKey();
                          const currentMonthExists = monthlyStats.some(m => m.monthKey === currentMonthKey);
                          const targetMonth = currentMonthExists ? currentMonthKey : monthlyStats[0].monthKey;
                          handleMonthChange(targetMonth);
                        }
                      }}
                      className={`px-4 py-2 text-sm font-medium transition-colors rounded-md ${monthlyReportSubTab === 'daily-breakdown'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <Calendar size={16} />
                        <span>Daily Breakdown</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Summary Statistics */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-blue-100 mb-1">Total Items</p>
                      <p className="text-2xl font-bold text-white">{comprehensiveMonthlyReport.items.length}</p>
                      <p className="text-xs text-blue-100 mt-2">Unique products sold</p>
                    </div>
                    <div className="w-12 h-12 bg-blue-400/30 rounded-lg flex items-center justify-center">
                      <Package size={24} />
                    </div>
                  </div>
                </div>
                <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-green-100 mb-1">Months Covered</p>
                      <p className="text-2xl font-bold text-white">{comprehensiveMonthlyReport.months.length}</p>
                      <p className="text-xs text-green-100 mt-2">{periodSubtitle}</p>
                    </div>
                    <div className="w-12 h-12 bg-green-400/30 rounded-lg flex items-center justify-center">
                      <Calendar size={24} />
                    </div>
                  </div>
                </div>
                <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-purple-100 mb-1">Total Transactions</p>
                      <p className="text-2xl font-bold text-white">{studentTransactions.length}</p>
                      <p className="text-xs text-purple-100 mt-2">{periodSubtitle}</p>
                    </div>
                    <div className="w-12 h-12 bg-purple-400/30 rounded-lg flex items-center justify-center">
                      <Receipt size={24} />
                    </div>
                  </div>
                </div>
                <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-orange-100 mb-1">Total Revenue</p>
                      <p className="text-2xl font-bold text-white">
                        {formatCurrency(studentTransactions.reduce((sum, t) => sum + (t.totalAmount || 0), 0))}
                      </p>
                      <p className="text-xs text-orange-100 mt-2">{periodSubtitle}</p>
                    </div>
                    <div className="w-12 h-12 bg-orange-400/30 rounded-lg flex items-center justify-center">
                      <DollarSign size={24} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Monthly Report Content with Unified Header */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {/* Unified Header with Toggle */}
                <div className="px-6 py-4 border-b border-gray-200">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-1">
                      {monthlyReportSubTab === 'monthly-sale' ? (
                        <>
                          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                            <FileText className="text-blue-600" size={20} />
                          </div>
                          <div>
                            <h2 className="text-2xl font-bold text-gray-900">Monthly Sale Report</h2>
                            <p className="text-sm text-gray-600 mt-1">
                              Comprehensive view of all items sold across all months
                            </p>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                            <Calendar className="text-green-600" size={20} />
                          </div>
                          <div>
                            <h2 className="text-2xl font-bold text-gray-900">
                              Daily Breakdown
                            </h2>
                            <p className="text-sm text-gray-600 mt-1">
                              {isCustomDailyRangeActive && dailyBreakdownReport?.dateRangeText
                                ? `Daily breakdown of sales for ${dailyBreakdownReport.dateRangeText}`
                                : 'Daily breakdown of sales for selected month'}
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex items-center flex-wrap gap-3">
                      {/* Month Selector & Date Range - Show only when Daily Breakdown is selected */}
                      {monthlyReportSubTab === 'daily-breakdown' && (
                        <>
                          <select
                            value={activeMonthDropdownValue}
                            onChange={(e) => handleMonthChange(e.target.value)}
                            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-sm font-medium"
                          >
                            <option value="">Select a month</option>
                            <option value="custom">Custom Range (Across Months)</option>
                            {monthlyStats.map((month) => {
                              const range = getMonthDateRange(month.monthKey);
                              const startFmt = formatOptionDate(range.start);
                              const endFmt = formatOptionDate(range.end);
                              return (
                                <option key={month.monthKey} value={month.monthKey}>
                                  {month.month} ({startFmt} - {endFmt})
                                </option>
                              );
                            })}
                          </select>
                          {(selectedMonthForDaily || dailyStartDate || dailyEndDate) && (
                            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-1 text-xs font-medium text-gray-700 shadow-sm">
                              <Calendar size={14} className="text-gray-500 flex-shrink-0" />
                              <span className="text-gray-500 whitespace-nowrap">Date:</span>
                              <input
                                type="date"
                                value={dailyStartDate}
                                max={dailyEndDate || undefined}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDailyStartDate(val);
                                  if (dailyEndDate && val > dailyEndDate) {
                                    setDailyEndDate(val);
                                  }
                                }}
                                className="border border-gray-300 rounded px-1.5 py-1 text-xs bg-white text-gray-800 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                                title="Start Date"
                              />
                              <span className="text-gray-400">to</span>
                              <input
                                type="date"
                                value={dailyEndDate}
                                min={dailyStartDate || undefined}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDailyEndDate(val);
                                  if (dailyStartDate && val < dailyStartDate) {
                                    setDailyStartDate(val);
                                  }
                                }}
                                className="border border-gray-300 rounded px-1.5 py-1 text-xs bg-white text-gray-800 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                                title="End Date"
                              />
                              {isCustomDailyRangeActive && (
                                <button
                                  type="button"
                                  onClick={handleResetDailyDateRange}
                                  className="p-1 text-gray-400 hover:text-red-500 rounded transition-colors ml-0.5"
                                  title="Reset date range to full month"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )}
                      {productsLoading && (
                        <div className="w-6 h-6 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Monthly Sale Report Content */}
                {monthlyReportSubTab === 'monthly-sale' && (
                  <div>
                    {comprehensiveMonthlyReport.items.length === 0 ? (
                      <div className="text-center py-12">
                        <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                        <p className="text-gray-500">No monthly data available</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 sticky top-0 z-10">
                            <tr>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200">
                                S.No
                              </th>
                              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200 min-w-[300px]">
                                Item Name
                              </th>
                              {comprehensiveMonthlyReport.months.map((month, idx) => (
                                <th
                                  key={month.key}
                                  className={`px-3 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider ${idx < comprehensiveMonthlyReport.months.length - 1 ? 'border-r border-gray-200' : ''
                                    }`}
                                  title={month.fullName}
                                >
                                  {month.name}
                                </th>
                              ))}
                              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-100">
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {/* Monthly Revenue/Income Summary Row */}
                            <tr className="bg-gradient-to-r from-green-50 to-emerald-50 font-bold border-b border-green-200">
                              <td colSpan={2} className="px-4 py-3 text-gray-900 border-r border-gray-300">
                                MONTHLY INCOME
                              </td>
                              {comprehensiveMonthlyReport.months.map((month, monthIdx) => {
                                const monthRevenue = comprehensiveMonthlyReport.monthlyRevenue.get(month.key) || 0;
                                return (
                                  <td
                                    key={month.key}
                                    className={`px-3 py-3 whitespace-nowrap text-right text-green-700 font-bold ${monthIdx < comprehensiveMonthlyReport.months.length - 1 ? 'border-r border-gray-300' : ''
                                      }`}
                                  >
                                    {monthRevenue > 0 ? formatCurrency(monthRevenue) : '-'}
                                  </td>
                                );
                              })}
                              <td className="px-4 py-3 whitespace-nowrap text-right text-green-800 font-bold bg-green-100">
                                {formatCurrency(
                                  Array.from(comprehensiveMonthlyReport.monthlyRevenue.values()).reduce(
                                    (sum, revenue) => sum + revenue,
                                    0
                                  )
                                )}
                              </td>
                            </tr>
                            {/* College Transfers row per month */}
                            <tr className="bg-amber-50/80 font-bold border-b-2 border-amber-300">
                              <td colSpan={2} className="px-4 py-3 text-amber-800 border-r border-gray-300">
                                COLLEGE TRANSFERS
                              </td>
                              {comprehensiveMonthlyReport.months.map((month, monthIdx) => {
                                const transferRev = comprehensiveMonthlyReport.monthlyTransferRevenue.get(month.key) || 0;
                                return (
                                  <td
                                    key={month.key}
                                    className={`px-3 py-3 whitespace-nowrap text-right text-amber-700 font-bold ${monthIdx < comprehensiveMonthlyReport.months.length - 1 ? 'border-r border-gray-300' : ''
                                      }`}
                                  >
                                    {transferRev > 0 ? formatCurrency(transferRev) : '-'}
                                  </td>
                                );
                              })}
                              <td className="px-4 py-3 whitespace-nowrap text-right text-amber-800 font-bold bg-amber-100/50">
                                {formatCurrency(
                                  Array.from(comprehensiveMonthlyReport.monthlyTransferRevenue.values()).reduce(
                                    (sum, rev) => sum + rev,
                                    0
                                  )
                                )}
                              </td>
                            </tr>
                            {comprehensiveMonthlyReport.items.map((itemName, itemIndex) => {
                              const itemSales = comprehensiveMonthlyReport.itemMonthlySales.get(itemName) || new Map();
                              const currentPrice = getProductPrice(itemName);
                              const rowTotal = Array.from(itemSales.values()).reduce((sum, qty) => sum + qty, 0);
                              const isEven = itemIndex % 2 === 0;

                              return (
                                <tr
                                  key={itemIndex}
                                  className={`hover:bg-blue-50 transition-colors ${isEven ? 'bg-white' : 'bg-gray-50/50'}`}
                                >
                                  <td className="px-4 py-3 whitespace-nowrap text-gray-600 font-medium border-r border-gray-200">
                                    {itemIndex + 1}
                                  </td>
                                  <td className="px-4 py-3 text-gray-900 font-medium border-r border-gray-200">
                                    {itemName}
                                    {currentPrice > 0 && (
                                      <span className="text-gray-600 font-normal ml-2">
                                        ({formatCurrency(currentPrice)})
                                      </span>
                                    )}
                                  </td>
                                  {comprehensiveMonthlyReport.months.map((month, monthIdx) => {
                                    const qty = itemSales.get(month.key) || 0;
                                    return (
                                      <td
                                        key={month.key}
                                        className={`px-3 py-3 whitespace-nowrap text-right font-medium ${qty > 0 ? 'text-gray-900' : 'text-gray-400'
                                          } ${monthIdx < comprehensiveMonthlyReport.months.length - 1 ? 'border-r border-gray-200' : ''}`}
                                      >
                                        {qty > 0 ? qty : '-'}
                                      </td>
                                    );
                                  })}
                                  <td className="px-4 py-3 whitespace-nowrap text-right font-bold text-gray-900 bg-gray-100">
                                    {rowTotal > 0 ? rowTotal : '-'}
                                  </td>
                                </tr>
                              );
                            })}
                            {/* Total Row */}
                            <tr className="bg-gray-100 font-bold">
                              <td colSpan={2} className="px-4 py-3 text-gray-900 border-r border-gray-300">
                                GRAND TOTAL
                              </td>
                              {comprehensiveMonthlyReport.months.map((month, monthIdx) => {
                                const monthTotal = comprehensiveMonthlyReport.monthlyTotals.get(month.key) || 0;
                                return (
                                  <td
                                    key={month.key}
                                    className={`px-3 py-3 whitespace-nowrap text-right text-gray-900 ${monthIdx < comprehensiveMonthlyReport.months.length - 1 ? 'border-r border-gray-300' : ''
                                      }`}
                                  >
                                    {monthTotal > 0 ? monthTotal : '-'}
                                  </td>
                                );
                              })}
                              <td className="px-4 py-3 whitespace-nowrap text-right text-gray-900 bg-blue-100">
                                {Array.from(comprehensiveMonthlyReport.monthlyTotals.values()).reduce((sum, total) => sum + total, 0)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Daily Breakdown Content */}
                {monthlyReportSubTab === 'daily-breakdown' && (
                  <div className="p-6">
                    {(selectedMonthForDaily || dailyStartDate || dailyEndDate) && (
                      (() => {
                        const selectedMonth = monthlyStats.find(m => m.monthKey === selectedMonthForDaily);
                        const allMonthlyDays = monthlyStats.flatMap(m => m.dayWiseBreakdown || []);
                        if (allMonthlyDays.length === 0) {
                          return (
                            <div className="text-center py-8 text-gray-500">
                              No daily data available
                            </div>
                          );
                        }

                        // Check if candidate pool should be cross-month or single month
                        const isCrossMonthRange = Boolean(
                          selectedMonthForDaily === 'custom' ||
                          (dailyStartDate && dailyEndDate && dailyStartDate.substring(0, 7) !== dailyEndDate.substring(0, 7)) ||
                          (dailyStartDate && selectedMonthForDaily && selectedMonthForDaily !== 'custom' && !dailyStartDate.startsWith(selectedMonthForDaily)) ||
                          (dailyEndDate && selectedMonthForDaily && selectedMonthForDaily !== 'custom' && !dailyEndDate.startsWith(selectedMonthForDaily))
                        );

                        const candidateTxs = isCrossMonthRange || !selectedMonth
                          ? revenueEligibleTransactions
                          : selectedMonth.transactions;

                        // Filter transactions according to dailyStartDate and dailyEndDate
                        const filteredTransactions = candidateTxs.filter(t => {
                          const date = getReportDate(t);
                          const d = date.toISOString().split('T')[0];
                          if (dailyStartDate && d < dailyStartDate) return false;
                          if (dailyEndDate && d > dailyEndDate) return false;
                          return true;
                        });

                        const nonTransferTxs = filteredTransactions.filter(
                          t => t.transactionType !== 'college_transfer' && t.transactionType !== 'branch_transfer'
                        );

                        let cardTotalAmount = 0;
                        let cardPaidAmount = 0;
                        let cardUnpaidAmount = 0;
                        let cardTxCount = 0;

                        if (dailyPaymentFilter === 'cash') {
                          cardPaidAmount = nonTransferTxs.filter(t => t.isPaid).reduce((sum, t) => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            if (method === 'cash') return sum + (t.totalAmount || 0);
                            if (method === 'split') return sum + (t.cashAmount || 0);
                            return sum;
                          }, 0);
                          cardUnpaidAmount = nonTransferTxs.filter(t => !t.isPaid).reduce((sum, t) => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            if (method === 'cash') return sum + (t.totalAmount || 0);
                            if (method === 'split') return sum + (t.cashAmount || 0);
                            return sum;
                          }, 0);
                          cardTotalAmount = cardPaidAmount + cardUnpaidAmount;
                          cardTxCount = nonTransferTxs.filter(t => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            return method === 'cash' || method === 'split';
                          }).length;
                        } else if (dailyPaymentFilter === 'online') {
                          const isOnline = (m) => ['online', 'gpay', 'phonepe', 'net banking'].includes((m || '').toLowerCase());
                          cardPaidAmount = nonTransferTxs.filter(t => t.isPaid).reduce((sum, t) => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            if (isOnline(method)) return sum + (t.totalAmount || 0);
                            if (method === 'split') return sum + (t.onlineAmount || 0);
                            return sum;
                          }, 0);
                          cardUnpaidAmount = nonTransferTxs.filter(t => !t.isPaid).reduce((sum, t) => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            if (isOnline(method)) return sum + (t.totalAmount || 0);
                            if (method === 'split') return sum + (t.onlineAmount || 0);
                            return sum;
                          }, 0);
                          cardTotalAmount = cardPaidAmount + cardUnpaidAmount;
                          cardTxCount = nonTransferTxs.filter(t => {
                            const method = (t.paymentMethod || '').toLowerCase();
                            return isOnline(method) || method === 'split';
                          }).length;
                        } else {
                          cardTotalAmount = nonTransferTxs.reduce((sum, t) => sum + (t.totalAmount || 0), 0);
                          cardPaidAmount = nonTransferTxs.filter(t => t.isPaid).reduce((sum, t) => sum + (t.totalAmount || 0), 0);
                          cardUnpaidAmount = nonTransferTxs.filter(t => !t.isPaid).reduce((sum, t) => sum + (t.totalAmount || 0), 0);
                          cardTxCount = filteredTransactions.length;
                        }

                        return (
                          <div className="space-y-4">
                            {/* Month Summary Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                              <div className="bg-blue-50 rounded-lg p-4">
                                <p className="text-xs text-gray-600 mb-1">
                                  Total Amount {dailyPaymentFilter === 'cash' ? '(Cash)' : (dailyPaymentFilter === 'online' ? '(Online)' : '')}
                                </p>
                                <p className="text-lg font-bold text-blue-700">{formatCurrency(cardTotalAmount)}</p>
                              </div>
                              <div className="bg-green-50 rounded-lg p-4">
                                <p className="text-xs text-gray-600 mb-1">
                                  Paid Amount {dailyPaymentFilter === 'cash' ? '(Cash)' : (dailyPaymentFilter === 'online' ? '(Online)' : '')}
                                </p>
                                <p className="text-lg font-bold text-green-700">{formatCurrency(cardPaidAmount)}</p>
                              </div>
                              <div className="bg-red-50 rounded-lg p-4">
                                <p className="text-xs text-gray-600 mb-1">
                                  Unpaid Amount {dailyPaymentFilter === 'cash' ? '(Cash)' : (dailyPaymentFilter === 'online' ? '(Online)' : '')}
                                </p>
                                <p className="text-lg font-bold text-red-700">{formatCurrency(cardUnpaidAmount)}</p>
                              </div>
                              <div className="bg-purple-50 rounded-lg p-4">
                                <p className="text-xs text-gray-600 mb-1">
                                  Transactions {dailyPaymentFilter === 'cash' ? '(Cash)' : (dailyPaymentFilter === 'online' ? '(Online)' : '')}
                                </p>
                                <p className="text-lg font-bold text-purple-700">{cardTxCount}</p>
                              </div>
                            </div>
                            <p className="text-xs text-gray-500 mb-4">Revenue includes student sales and paid college/branch transfers.</p>

                            {/* Daily Sales Table - Items as Rows, Days as Columns */}
                            {dailyBreakdownReport ? (
                              <div className="overflow-x-auto border border-gray-200 rounded-lg">
                                <table className="w-full text-sm">
                                  <thead className="bg-gray-50 sticky top-0 z-10">
                                    <tr>
                                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200">
                                        S.No
                                      </th>
                                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200 min-w-[240px]">
                                        Item Name
                                      </th>
                                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200">
                                        Price
                                      </th>
                                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider border-r border-gray-200 min-w-[140px]">
                                        Group
                                      </th>
                                      {dailyBreakdownReport.days.map((day, idx) => (
                                        <th
                                          key={day.key}
                                          className={`px-3 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider ${idx < dailyBreakdownReport.days.length - 1 ? 'border-r border-gray-200' : ''
                                            }`}
                                          title={day.fullDate}
                                        >
                                          {day.name}
                                        </th>
                                      ))}
                                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-100 border-r border-gray-200">
                                        Total
                                      </th>
                                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-100 border-r border-gray-200 min-w-[120px]">
                                        Total Amount
                                      </th>
                                      <th className="px-4 py-3 text-right text-xs font-semibold text-teal-800 uppercase tracking-wider bg-teal-50 min-w-[140px]">
                                        Group Overall Sale
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="bg-white divide-y divide-gray-200">
                                    {/* Daily Revenue/Income Summary Row */}
                                    <tr className="bg-gradient-to-r from-green-50 to-emerald-50 font-bold border-b-2 border-green-300">
                                      <td colSpan={4} className="px-4 py-3 text-gray-900 border-r border-gray-300">
                                        DAILY INCOME
                                      </td>
                                      {dailyBreakdownReport.days.map((day, dayIdx) => {
                                        const dayRevenue = dailyBreakdownReport.dailyRevenue.get(day.key) || 0;
                                        return (
                                          <td
                                            key={day.key}
                                            className={`px-3 py-3 whitespace-nowrap text-right text-green-700 font-bold ${dayIdx < dailyBreakdownReport.days.length - 1 ? 'border-r border-gray-300' : ''
                                              }`}
                                          >
                                            {dayRevenue > 0 ? formatCurrency(dayRevenue) : '-'}
                                          </td>
                                        );
                                      })}
                                      <td className="px-4 py-3 whitespace-nowrap text-right text-green-800 font-bold bg-green-100 border-r border-green-200">
                                        {formatCurrency(
                                          Array.from(dailyBreakdownReport.dailyRevenue.values()).reduce(
                                            (sum, revenue) => sum + revenue,
                                            0
                                          )
                                        )}
                                      </td>
                                      <td className="px-4 py-3 bg-green-100 border-r border-green-200"></td>
                                      <td className="px-4 py-3 bg-green-100"></td>
                                    </tr>
                                    {/* College Transfers row (amount per day in table) */}
                                    <tr className="bg-amber-50/80 font-medium border-b border-amber-200">
                                      <td className="px-4 py-2 text-gray-600 border-r border-gray-200"></td>
                                      <td colSpan={3} className="px-4 py-2 text-amber-800 border-r border-gray-200">College Transfers</td>
                                      {dailyBreakdownReport.days.map((day, dayIdx) => {
                                        const transferRev = dailyBreakdownReport.dailyTransferRevenue?.get(day.key) || 0;
                                        return (
                                          <td
                                            key={day.key}
                                            className={`px-3 py-2 whitespace-nowrap text-right ${transferRev > 0 ? 'text-amber-800 font-medium' : 'text-gray-400'} ${dayIdx < dailyBreakdownReport.days.length - 1 ? 'border-r border-gray-200' : ''}`}
                                          >
                                            {transferRev > 0 ? formatCurrency(transferRev) : '-'}
                                          </td>
                                        );
                                      })}
                                      <td className="px-4 py-2 whitespace-nowrap text-right text-amber-800 font-medium bg-amber-100 border-r border-amber-200">
                                        {formatCurrency(
                                          Array.from(dailyBreakdownReport.dailyTransferRevenue?.values() || []).reduce(
                                            (sum, rev) => sum + rev,
                                            0
                                          )
                                        )}
                                      </td>
                                      <td className="px-4 py-2 bg-amber-100 border-r border-amber-200"></td>
                                      <td className="px-4 py-2 bg-amber-100"></td>
                                    </tr>
                                    {/* Item Rows */}
                                    {(() => {
                                      // Pre-compute group span & totals for merged Group Total cell
                                      const groupMetaByIdx = new Map();
                                      let runStart = 0;
                                      const itemsList = dailyBreakdownReport.items;
                                      const getGrpKey = (name) => (getProductGroup(name) || '').trim().toLowerCase();
                                      const getRowDisplayQty = (name) => {
                                        const sAll = dailyBreakdownReport.itemDailySales.get(name) || new Map();
                                        const sCash = dailyBreakdownReport.itemDailySalesCash?.get(name) || new Map();
                                        const sOnline = dailyBreakdownReport.itemDailySalesOnline?.get(name) || new Map();
                                        const tAll = Array.from(sAll.values()).reduce((s, q) => s + q, 0);
                                        const tCash = Array.from(sCash.values()).reduce((s, q) => s + q, 0);
                                        const tOnline = Array.from(sOnline.values()).reduce((s, q) => s + q, 0);
                                        return dailyPaymentFilter === 'cash' ? tCash : (dailyPaymentFilter === 'online' ? tOnline : tAll);
                                      };

                                      while (runStart < itemsList.length) {
                                        const key = getGrpKey(itemsList[runStart]);
                                        let runEnd = runStart;
                                        let sumQty = 0;
                                        let sumAmount = 0;
                                        while (runEnd < itemsList.length && getGrpKey(itemsList[runEnd]) === key) {
                                          const q = getRowDisplayQty(itemsList[runEnd]);
                                          const p = getProductPrice(itemsList[runEnd]);
                                          sumQty += q;
                                          sumAmount += q * (p || 0);
                                          runEnd += 1;
                                        }
                                        groupMetaByIdx.set(runStart, { rowSpan: runEnd - runStart, sumQty, sumAmount });
                                        runStart = runEnd;
                                      }

                                      return itemsList.map((itemName, itemIndex) => {
                                        const itemSales = dailyBreakdownReport.itemDailySales.get(itemName) || new Map();
                                        const itemSalesCash = dailyBreakdownReport.itemDailySalesCash?.get(itemName) || new Map();
                                        const itemSalesOnline = dailyBreakdownReport.itemDailySalesOnline?.get(itemName) || new Map();
                                        const currentPrice = getProductPrice(itemName);
                                        const currentGroup = getProductGroup(itemName);
                                        const rowTotal = Array.from(itemSales.values()).reduce((sum, qty) => sum + qty, 0);
                                        const rowCashTotal = Array.from(itemSalesCash.values()).reduce((sum, qty) => sum + qty, 0);
                                        const rowOnlineTotal = Array.from(itemSalesOnline.values()).reduce((sum, qty) => sum + qty, 0);
                                        const isEven = itemIndex % 2 === 0;
                                        const groupMeta = groupMetaByIdx.get(itemIndex);

                                        return (
                                          <tr
                                            key={itemIndex}
                                            className={`hover:bg-blue-50 transition-colors ${isEven ? 'bg-white' : 'bg-gray-50/50'}`}
                                          >
                                            <td className="px-4 py-3 whitespace-nowrap text-gray-600 font-medium border-r border-gray-200">
                                              {itemIndex + 1}
                                            </td>
                                            <td className="px-4 py-3 text-gray-900 font-medium border-r border-gray-200">
                                              {itemName}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap text-right text-gray-700 border-r border-gray-200">
                                              {currentPrice > 0 ? formatCurrency(currentPrice) : '-'}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap border-r border-gray-200">
                                              {currentGroup ? (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-teal-700 border border-teal-200">
                                                  {currentGroup}
                                                </span>
                                              ) : (
                                                <span className="text-xs text-gray-400">Ungrouped</span>
                                              )}
                                            </td>
                                            {dailyBreakdownReport.days.map((day, dayIdx) => {
                                              const qty = itemSales.get(day.key) || 0;
                                              const cashQty = itemSalesCash.get(day.key) || 0;
                                              const onlineQty = itemSalesOnline.get(day.key) || 0;

                                              const displayQty = dailyPaymentFilter === 'cash' ? cashQty : (dailyPaymentFilter === 'online' ? onlineQty : qty);

                                              return (
                                                <td
                                                  key={day.key}
                                                  className={`px-3 py-3 whitespace-nowrap text-right font-medium ${displayQty > 0 ? 'text-gray-900' : 'text-gray-400'
                                                    } ${dayIdx < dailyBreakdownReport.days.length - 1 ? 'border-r border-gray-200' : ''}`}
                                                >
                                                  {displayQty > 0 ? displayQty : '-'}
                                                </td>
                                              );
                                            })}
                                            <td className="px-4 py-3 whitespace-nowrap text-right font-bold text-gray-900 bg-gray-100 border-r border-gray-200">
                                              {(() => {
                                                const displayRowTotal = dailyPaymentFilter === 'cash' ? rowCashTotal : (dailyPaymentFilter === 'online' ? rowOnlineTotal : rowTotal);
                                                return displayRowTotal > 0 ? displayRowTotal : '-';
                                              })()}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap text-right font-bold text-gray-900 bg-gray-100 border-r border-gray-200">
                                              {(() => {
                                                const displayRowTotal = dailyPaymentFilter === 'cash' ? rowCashTotal : (dailyPaymentFilter === 'online' ? rowOnlineTotal : rowTotal);
                                                const rowAmt = displayRowTotal * (currentPrice || 0);
                                                return rowAmt > 0 ? formatCurrency(rowAmt) : '-';
                                              })()}
                                            </td>
                                            {groupMeta && (
                                              <td
                                                rowSpan={groupMeta.rowSpan}
                                                className="px-4 py-3 whitespace-nowrap text-right align-middle font-bold text-teal-800 bg-teal-50/70 border-l border-teal-200"
                                              >
                                                {groupMeta.sumAmount > 0 ? formatCurrency(groupMeta.sumAmount) : '-'}
                                              </td>
                                            )}
                                          </tr>
                                        );
                                      });
                                    })()}
                                    {/* Total Row */}
                                    <tr className="bg-gray-100 font-bold">
                                      <td colSpan={4} className="px-4 py-3 text-gray-900 border-r border-gray-300">
                                        GRAND TOTAL
                                      </td>
                                      {dailyBreakdownReport.days.map((day, dayIdx) => {
                                        const dayTotal = dailyBreakdownReport.dailyTotals.get(day.key) || 0;
                                        const dayCashTotal = dailyBreakdownReport.dailyTotalsCash?.get(day.key) || 0;
                                        const dayOnlineTotal = dailyBreakdownReport.dailyTotalsOnline?.get(day.key) || 0;
                                        const displayDayTotal = dailyPaymentFilter === 'cash' ? dayCashTotal : (dailyPaymentFilter === 'online' ? dayOnlineTotal : dayTotal);
                                        return (
                                          <td
                                            key={day.key}
                                            className={`px-3 py-3 whitespace-nowrap text-right text-gray-900 ${dayIdx < dailyBreakdownReport.days.length - 1 ? 'border-r border-gray-300' : ''
                                              }`}
                                          >
                                            {displayDayTotal > 0 ? (
                                              <div>
                                                <div>{displayDayTotal}</div>
                                                {dailyPaymentFilter === 'all' && (dayCashTotal > 0 || dayOnlineTotal > 0) && (
                                                  <div className="text-[10px] text-gray-500 font-normal mt-0.5">
                                                    {dayCashTotal > 0 && <span>C:{dayCashTotal}</span>}
                                                    {dayCashTotal > 0 && dayOnlineTotal > 0 && <span> | </span>}
                                                    {dayOnlineTotal > 0 && <span>O:{dayOnlineTotal}</span>}
                                                  </div>
                                                )}
                                              </div>
                                            ) : (
                                              '-'
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="px-4 py-3 whitespace-nowrap text-right text-gray-900 bg-blue-100 border-r border-blue-200">
                                        {(() => {
                                          const totalsArray = Array.from(dailyBreakdownReport.dailyTotals.values());
                                          const grandTotal = totalsArray.reduce((sum, total) => sum + total, 0);
                                          const grandCashTotal = Array.from(dailyBreakdownReport.dailyTotalsCash?.values() || []).reduce((sum, total) => sum + total, 0);
                                          const grandOnlineTotal = Array.from(dailyBreakdownReport.dailyTotalsOnline?.values() || []).reduce((sum, total) => sum + total, 0);
                                          
                                          const displayGrandTotal = dailyPaymentFilter === 'cash' ? grandCashTotal : (dailyPaymentFilter === 'online' ? grandOnlineTotal : grandTotal);
                                          return (
                                            <div>
                                              <div>{displayGrandTotal > 0 ? displayGrandTotal : '-'}</div>
                                              {dailyPaymentFilter === 'all' && grandTotal > 0 && (grandCashTotal > 0 || grandOnlineTotal > 0) && (
                                                <div className="text-[10px] text-gray-500 font-normal mt-0.5">
                                                  {grandCashTotal > 0 && <span>C:{grandCashTotal}</span>}
                                                  {grandCashTotal > 0 && grandOnlineTotal > 0 && <span> | </span>}
                                                  {grandOnlineTotal > 0 && <span>O:{grandOnlineTotal}</span>}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })()}
                                      </td>
                                      <td className="px-4 py-3 whitespace-nowrap text-right text-gray-900 bg-blue-100 border-r border-blue-200">
                                        {(() => {
                                          const grandAmount = dailyBreakdownReport.items.reduce((sum, itemName) => {
                                            const sAll = dailyBreakdownReport.itemDailySales.get(itemName) || new Map();
                                            const sCash = dailyBreakdownReport.itemDailySalesCash?.get(itemName) || new Map();
                                            const sOnline = dailyBreakdownReport.itemDailySalesOnline?.get(itemName) || new Map();
                                            const qty = dailyPaymentFilter === 'cash'
                                              ? Array.from(sCash.values()).reduce((s, q) => s + q, 0)
                                              : dailyPaymentFilter === 'online'
                                                ? Array.from(sOnline.values()).reduce((s, q) => s + q, 0)
                                                : Array.from(sAll.values()).reduce((s, q) => s + q, 0);
                                            return sum + qty * (getProductPrice(itemName) || 0);
                                          }, 0);
                                          return grandAmount > 0 ? formatCurrency(grandAmount) : '-';
                                        })()}
                                      </td>
                                      <td className="px-4 py-3 whitespace-nowrap text-right text-gray-900 bg-blue-100">
                                        {(() => {
                                          const grandAmount = dailyBreakdownReport.items.reduce((sum, itemName) => {
                                            const sAll = dailyBreakdownReport.itemDailySales.get(itemName) || new Map();
                                            const sCash = dailyBreakdownReport.itemDailySalesCash?.get(itemName) || new Map();
                                            const sOnline = dailyBreakdownReport.itemDailySalesOnline?.get(itemName) || new Map();
                                            const qty = dailyPaymentFilter === 'cash'
                                              ? Array.from(sCash.values()).reduce((s, q) => s + q, 0)
                                              : dailyPaymentFilter === 'online'
                                                ? Array.from(sOnline.values()).reduce((s, q) => s + q, 0)
                                                : Array.from(sAll.values()).reduce((s, q) => s + q, 0);
                                            return sum + qty * (getProductPrice(itemName) || 0);
                                          }, 0);
                                          return grandAmount > 0 ? formatCurrency(grandAmount) : '-';
                                        })()}
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="text-center py-8 text-gray-500 bg-gray-50 rounded-lg border border-gray-200">
                                <p className="font-medium text-gray-700">No daily transactions found for the selected date range.</p>
                                <button
                                  type="button"
                                  onClick={handleResetDailyDateRange}
                                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-100 hover:bg-blue-200 rounded-lg transition-colors"
                                >
                                  <RefreshCw size={13} />
                                  <span>Reset to full month</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}
              </div>
            </div>
        </div>
      </div>

    </div>
  );
};

export default SaleReport;
