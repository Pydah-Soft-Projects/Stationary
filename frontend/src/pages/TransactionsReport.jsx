import { useState, useEffect, useMemo, useCallback } from 'react';
import { Search, Trash2, Receipt, Eye, X, Calendar, Building2, ChevronLeft, ChevronRight, Filter, DollarSign, TrendingUp, ShoppingCart, AlertCircle, RefreshCw, CheckCircle2, ChevronUp, ChevronDown } from 'lucide-react';
import { apiUrl } from '../utils/api';
import { useReportsData, formatDate, formatCurrency } from './reports/useReportsData';
import ReportHeader from './reports/ReportHeader';
import GenerateReportModal from './reports/GenerateReportModal';

const TransactionsReport = ({ currentUser }) => {
  const {
    isSuperAdmin,
    canEdit,
    transactions,
    setTransactions,
    loading,
    fetchError,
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
    availableCategories,
    allTransactionsLoaded,
    syncingInBackground,
    totalTransactionsCount,
    loadedTransactionsCount,
    fetchTransactions,
    fetchProducts,
    fetchAcademicKits,
    calculateDayEndSales,
  } = useReportsData(currentUser, { autoFetchTransactions: true, autoFetchStock: false });

  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState({
    course: '',
    branch: '',
    year: '',
    studentId: '',
    transactionType: '',
    paymentMethod: '',
    isPaid: '',
    startDate: '',
    endDate: '',
  });
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [branchTransferPage, setBranchTransferPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const branchOptions = useMemo(() => {
    const branchMap = new Map();
    const activeCourseFilter = filters.course ? filters.course.trim().toLowerCase() : '';

    const addBranch = (b) => {
      if (!b) return;
      const bName = typeof b === 'object' ? (b?.displayName || b?.name) : String(b);
      if (!bName || typeof bName !== 'string') return;
      const trimmed = bName.trim();
      if (!trimmed || /^\d+$/.test(trimmed)) return;
      const lower = trimmed.toLowerCase();
      const nonAcademic = ['admin office', 'admissions cell', 'office', 'central office', 'n/a', 'na', 'general', 'null', 'undefined', 'all'];
      if (nonAcademic.includes(lower)) return;
      if (!branchMap.has(lower)) {
        branchMap.set(lower, trimmed);
      }
    };

    // 1. From academicCourses master data
    (academicCourses || []).forEach(c => {
      const cName = typeof c === 'string' ? c : (c?.displayName || c?.name);
      if (cName && typeof cName === 'string') {
        let name = cName.trim();
        if (/^diploma\s+in\s+/i.test(name)) name = 'DIPLOMA';
        const lower = name.toLowerCase();
        const isMatch = !activeCourseFilter || lower === activeCourseFilter || lower.startsWith(activeCourseFilter + ' in');
        if (isMatch) {
          (c.branches || []).forEach(b => addBranch(b));
        }
      }
    });

    // 2. From loaded transactions
    (transactions || []).forEach(t => {
      const s = t.student;
      if (s) {
        let cName = (s.course || '').trim();
        if (/^diploma\s+in\s+/i.test(cName)) cName = 'DIPLOMA';
        const lower = cName.toLowerCase();
        const isMatch = !activeCourseFilter || lower === activeCourseFilter || lower.startsWith(activeCourseFilter + ' in');
        if (isMatch && s.branch) {
          addBranch(s.branch);
        }
      }
    });

    return Array.from(branchMap.values()).sort((a, b) => a.localeCompare(b));
  }, [academicCourses, transactions, filters.course]);

  const yearOptions = useMemo(() => {
    const yearSet = new Set([1, 2, 3, 4]);
    const activeCourseFilter = filters.course ? filters.course.trim().toLowerCase() : '';

    (academicCourses || []).forEach(c => {
      const cName = typeof c === 'string' ? c : (c?.displayName || c?.name);
      if (cName && typeof cName === 'string') {
        let name = cName.trim();
        if (/^diploma\s+in\s+/i.test(name)) name = 'DIPLOMA';
        const lower = name.toLowerCase();
        const isMatch = !activeCourseFilter || lower === activeCourseFilter || lower.startsWith(activeCourseFilter + ' in');
        if (isMatch) {
          (c.years || []).forEach(y => {
            const num = Number(y);
            if (!Number.isNaN(num) && num > 0) yearSet.add(num);
          });
        }
      }
    });

    (transactions || []).forEach(t => {
      const s = t.student;
      if (s) {
        let cName = (s.course || '').trim();
        if (/^diploma\s+in\s+/i.test(cName)) cName = 'DIPLOMA';
        const lower = cName.toLowerCase();
        const isMatch = !activeCourseFilter || lower === activeCourseFilter || lower.startsWith(activeCourseFilter + ' in');
        if (isMatch && s.year) {
          const num = Number(s.year);
          if (!Number.isNaN(num) && num > 0) yearSet.add(num);
        }
      }
    });

    return Array.from(yearSet).filter(y => !Number.isNaN(y) && y > 0).sort((a, b) => a - b);
  }, [academicCourses, transactions, filters.course]);

  useEffect(() => {
    fetchTransactions(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const filteredTransactions = useMemo(() => {
    if (!Array.isArray(transactions)) return [];
    return transactions.filter(transaction => {
      // Filter by transaction type if selected
      if (filters.transactionType) {
        const transType = transaction.transactionType || 'student';
        if (transType !== filters.transactionType) {
          // Compatibility for college/branch transfers
          const isTransferFilter = filters.transactionType === 'college_transfer' || filters.transactionType === 'branch_transfer';
          const isTransferType = transType === 'college_transfer' || transType === 'branch_transfer';

          if (isTransferFilter && isTransferType) {
            // Allow match
          } else {
            return false;
          }
        }
      }

      // Filter by course
      if (filters.course && transaction.student?.course) {
        const c1 = transaction.student.course.trim().toLowerCase();
        const c2 = filters.course.trim().toLowerCase();
        if (c1 !== c2 && !c1.startsWith(c2 + ' in')) return false;
      }

      // Filter by branch
      if (filters.branch) {
        const sBranch = (transaction.student?.branch || transaction.employee?.division || '').trim().toLowerCase();
        if (sBranch !== filters.branch.trim().toLowerCase()) return false;
      }

      // Filter by year
      if (filters.year) {
        const sYear = String(transaction.student?.year || '').trim();
        if (sYear !== String(filters.year).trim()) return false;
      }

      const matchesSearch =
        transaction.transactionId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        transaction.student?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        transaction.student?.studentId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        transaction.collegeTransfer?.collegeName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        transaction.branchTransfer?.branchName?.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    });
  }, [transactions, searchTerm, filters.transactionType, filters.course, filters.branch, filters.year]);

  // Separate student transactions and college transfers
  const studentTransactions = useMemo(() => {
    return filteredTransactions.filter(t => !t.transactionType || t.transactionType === 'student' || t.transactionType === 'employee');
  }, [filteredTransactions]);

  // Transactions that count toward revenue: all student + paid college/branch transfers (for monthly/daily reports)
  const revenueEligibleTransactions = useMemo(() => {
    return filteredTransactions.filter(t => {
      if (t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer') {
        return t.isPaid === true;
      }
      return !t.transactionType || t.transactionType === 'student' || t.transactionType === 'employee';
    });
  }, [filteredTransactions]);

  const branchTransfers = useMemo(() => {
    return filteredTransactions.filter(t => t.transactionType === 'branch_transfer' || t.transactionType === 'college_transfer');
  }, [filteredTransactions]);

  // For reports: college/branch transfers use transferDate (from StockTransfer), others use transactionDate
  const getReportDate = useCallback((transaction) => {
    const isTransfer = transaction.transactionType === 'college_transfer' || transaction.transactionType === 'branch_transfer';
    const dateVal = isTransfer && transaction.transferDate ? transaction.transferDate : transaction.transactionDate;
    return new Date(dateVal);
  }, []);

  // Pagination for student transactions
  const studentTotalPages = Math.ceil(studentTransactions.length / itemsPerPage);
  const studentStartIndex = (currentPage - 1) * itemsPerPage;
  const studentEndIndex = studentStartIndex + itemsPerPage;
  const paginatedStudentTransactions = studentTransactions.slice(studentStartIndex, studentEndIndex);

  // Pagination for branch transfers
  const branchTransferTotalPages = Math.ceil(branchTransfers.length / itemsPerPage);
  const branchTransferStartIndex = (branchTransferPage - 1) * itemsPerPage;
  const branchTransferEndIndex = branchTransferStartIndex + itemsPerPage;
  const paginatedBranchTransfers = branchTransfers.slice(branchTransferStartIndex, branchTransferEndIndex);


  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
    setBranchTransferPage(1);
  }, [searchTerm, filters]);

  const handleDelete = async (transactionId) => {
    if (!canEdit) {
      alert('You do not have permission to delete transactions');
      return;
    }

    if (!window.confirm('Are you sure you want to delete this transaction?')) {
      return;
    }

    try {
      const response = await fetch(apiUrl(`/api/transactions/${transactionId}`), {
        method: 'DELETE',
      });

      if (response.ok) {
        setTransactions(prev => prev.filter(t => t._id !== transactionId));
        alert('Transaction deleted successfully');
      } else {
        throw new Error('Failed to delete transaction');
      }
    } catch (error) {
      console.error('Error deleting transaction:', error);
      alert('Error deleting transaction');
    }
  };

  const handleViewDetails = (transaction) => {
    setSelectedTransaction(transaction);
  };

  const statistics = useMemo(() => {
    const allRevenueTxs = revenueEligibleTransactions;
    const isTransfer = (t) => t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer';

    // Regular sales for main totals
    const regularTxs = allRevenueTxs.filter(t => !isTransfer(t));
    const transferTxs = allRevenueTxs.filter(t => isTransfer(t));

    const totalAmount = regularTxs.reduce((sum, t) => sum + (t.totalAmount || 0), 0);
    const paidTransactions = regularTxs.filter(t => t.isPaid);
    const unpaidTransactions = regularTxs.filter(t => !t.isPaid);
    const paidAmount = paidTransactions.reduce((sum, t) => sum + (t.totalAmount || 0), 0);
    const unpaidAmount = unpaidTransactions.reduce((sum, t) => sum + (t.totalAmount || 0), 0);

    // Track transfers separately
    const transferAmount = transferTxs.reduce((sum, t) => sum + (t.totalAmount || 0), 0);

    // Calculate items sold using existing function (pass revenue-eligible for amounts; items sold = student only inside)
    const salesData = calculateDayEndSales(allRevenueTxs);

    return {
      totalTransactions: regularTxs.length,
      transferTransactions: transferTxs.length,
      totalAmount,
      transferAmount,
      paidCount: paidTransactions.length,
      paidAmount,
      unpaidCount: unpaidTransactions.length,
      unpaidAmount,
      itemsSold: salesData.itemsSold,
      totalItemsSold: salesData.statistics.totalItemsSold,
    };
  }, [revenueEligibleTransactions, calculateDayEndSales]);


  return (
    <div className="min-h-screen bg-background text-text-main p-6">
      <div className="mx-auto">
        <ReportHeader
          title="Transactions"
          icon={Receipt}
          isSuperAdmin={isSuperAdmin}
          selectedCollege={selectedCollege}
          setSelectedCollege={setSelectedCollege}
          colleges={colleges}
          selectedCollegeData={selectedCollegeData}
          onOpenReportModal={() => setShowReportModal(true)}
        />

        <div className="space-y-6">
              {/* Filters Section */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 mr-auto">
                    <Filter className="text-blue-600" size={18} />
                    <span className="text-sm font-medium text-gray-700">Filters:</span>
                  </div>
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                    <input
                      type="text"
                      placeholder="Search by transaction ID, student name, or student ID..."
                      className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <select
                    value={filters.course}
                    onChange={(e) => setFilters({ ...filters, course: e.target.value, branch: '', year: '' })}
                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[150px]"
                  >
                    <option value="">All Courses</option>
                    {courseOptions.map(course => (
                      <option key={course} value={course}>{course.toUpperCase()}</option>
                    ))}
                  </select>
                  <select
                    value={filters.branch}
                    onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[150px]"
                  >
                    <option value="">All Branches</option>
                    {branchOptions.map(branch => (
                      <option key={branch} value={branch}>{branch.toUpperCase()}</option>
                    ))}
                  </select>
                  <select
                    value={filters.year}
                    onChange={(e) => setFilters({ ...filters, year: e.target.value })}
                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[130px]"
                  >
                    <option value="">All Years</option>
                    {yearOptions.map(year => (
                      <option key={year} value={String(year)}>Year {year}</option>
                    ))}
                  </select>
                  <select
                    value={filters.transactionType}
                    onChange={(e) => setFilters({ ...filters, transactionType: e.target.value })}
                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[180px]"
                  >
                    <option value="">All Transactions</option>
                    <option value="student">Student Transactions</option>
                    <option value="employee">Employee Transactions</option>
                    <option value="college_transfer">College Transfers</option>
                  </select>
                  <select
                    value={filters.paymentMethod}
                    onChange={(e) => setFilters({ ...filters, paymentMethod: e.target.value })}
                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[170px]"
                  >
                    <option value="">All Payment Methods</option>
                    <option value="cash">Cash</option>
                    <option value="online">Online</option>
                    <option value="split">Split</option>
                    <option value="transfer">Transfer</option>
                  </select>

                  {/* Expandable Filters Section */}
                  {filtersExpanded && (
                    <>
                      <select
                        value={filters.isPaid}
                        onChange={(e) => setFilters({ ...filters, isPaid: e.target.value })}
                        className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent min-w-[160px]"
                      >
                        <option value="">All Payment Status</option>
                        <option value="true">Paid</option>
                        <option value="false">Unpaid</option>
                      </select>
                      <div className="relative min-w-[160px]">
                        <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" />
                        <input
                          type="date"
                          placeholder="Start Date"
                          value={filters.startDate}
                          onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                      </div>
                      <div className="relative min-w-[160px]">
                        <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" />
                        <input
                          type="date"
                          placeholder="End Date"
                          value={filters.endDate}
                          onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                      </div>
                    </>
                  )}
                  <button
                    onClick={() => setFiltersExpanded(!filtersExpanded)}
                    className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors ml-auto"
                  >
                    {filtersExpanded ? (
                      <>
                        <ChevronUp size={16} />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown size={16} />
                        <span>More</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Live Syncing Progress Banner */}
              {syncingInBackground && (
                <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 border border-blue-200/80 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm animate-fadeIn">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                      <RefreshCw className="w-5 h-5 animate-spin" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-semibold text-gray-900">Streaming Live Transactions</h4>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-100 text-blue-800">
                          Live Progressive Sync
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5">
                        Showing <span className="font-semibold text-gray-800">{loadedTransactionsCount.toLocaleString()}</span> transactions • Streaming older records in background ({loadedTransactionsCount.toLocaleString()} of {totalTransactionsCount.toLocaleString()})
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

              {/* Statistics Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-blue-100 mb-1">Total Amount</p>
                      <p className="text-2xl font-bold text-white">{formatCurrency(statistics.totalAmount)}</p>
                      <p className="text-xs text-blue-100 mt-2">{statistics.totalTransactions} transaction{statistics.totalTransactions !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="w-12 h-12 bg-blue-400/30 rounded-lg flex items-center justify-center">
                      <DollarSign size={24} />
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-green-100 mb-1">Paid Amount</p>
                      <p className="text-2xl font-bold text-white">{formatCurrency(statistics.paidAmount)}</p>
                      <p className="text-xs text-green-100 mt-2">{statistics.paidCount} paid transaction{statistics.paidCount !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="w-12 h-12 bg-green-400/30 rounded-lg flex items-center justify-center">
                      <TrendingUp size={24} />
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-red-500 to-red-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-red-100 mb-1">Unpaid Amount</p>
                      <p className="text-2xl font-bold text-white">{formatCurrency(statistics.unpaidAmount)}</p>
                      <p className="text-xs text-red-100 mt-2">{statistics.unpaidCount} unpaid transaction{statistics.unpaidCount !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="w-12 h-12 bg-red-400/30 rounded-lg flex items-center justify-center">
                      <AlertCircle size={24} />
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl shadow-lg p-6 text-white">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-purple-100 mb-1">Items Sold</p>
                      <p className="text-2xl font-bold text-white">{statistics.totalItemsSold}</p>
                      <p className="text-xs text-purple-100 mt-2">{statistics.itemsSold.length} unique item{statistics.itemsSold.length !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="w-12 h-12 bg-purple-400/30 rounded-lg flex items-center justify-center">
                      <ShoppingCart size={24} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Items Sold Details - Expandable */}
              {/* {statistics.itemsSold.length > 0 && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div
                    className="px-6 py-4 border-b border-gray-200 flex items-center justify-between cursor-pointer hover:bg-gray-50 transition-colors"
                    onClick={() => setItemsSoldExpanded(!itemsSoldExpanded)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                        <ShoppingCart size={20} className="text-purple-600" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900">
                          Items Sold ({statistics.itemsSold.length} unique items)
                        </h3>
                        <p className="text-sm text-gray-500">Click to {itemsSoldExpanded ? 'collapse' : 'expand'} individual items sold</p>
                      </div>
                    </div>
                    <button className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors">
                      {itemsSoldExpanded ? (
                        <>
                          <ChevronUp size={18} />
                          <span>Collapse</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown size={18} />
                          <span>Expand</span>
                        </>
                      )}
                    </button>
                  </div>
                  {itemsSoldExpanded && (
                    <div className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto">
                        {statistics.itemsSold.map((item, index) => (
                          <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200 hover:border-purple-300 transition-colors">
                            <div className="flex-1">
                              <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                            </div>
                            <div className="ml-3">
                              <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-purple-100 text-purple-700 font-semibold text-base">
                                {item.quantity}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )} */}

              {/* Student Transactions Table */}
              {(filters.transactionType === '' || filters.transactionType === 'student') && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="px-6 py-4 border-b border-gray-200 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">Transaction Details</h3>
                      <p className="text-sm text-gray-500">Review student transactions and manage receipts</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {syncingInBackground ? (
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium rounded-full shadow-xs animate-pulse">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                          <span>Syncing ({loadedTransactionsCount.toLocaleString()} / {totalTransactionsCount.toLocaleString()})</span>
                        </div>
                      ) : allTransactionsLoaded && totalTransactionsCount > 0 ? (
                        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium rounded-full">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>All {totalTransactionsCount.toLocaleString()} loaded</span>
                        </div>
                      ) : null}
                      <span className="text-sm text-gray-600 bg-gray-100 px-3 py-1 rounded-full">
                        {studentTransactions.length.toLocaleString()} transactions
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-sm text-gray-600">Show:</label>
                        <select
                          value={itemsPerPage}
                          onChange={(e) => {
                            setItemsPerPage(Number(e.target.value));
                            setCurrentPage(1);
                          }}
                          className="px-2 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                          <option value={100}>100</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-16">
                      <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-4"></div>
                      <p className="text-gray-600">Loading transactions...</p>
                    </div>
                  ) : fetchError ? (
                    <div className="p-8 text-center bg-red-50 rounded-lg m-6 border border-red-200">
                      <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-2" />
                      <h4 className="text-lg font-semibold text-red-800 mb-1">Failed to load transactions</h4>
                      <p className="text-sm text-red-600 mb-4">{fetchError}</p>
                      <button
                        onClick={() => fetchTransactions()}
                        className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 transition-colors shadow-sm"
                      >
                        Retry Loading
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        {studentTransactions.length === 0 ? (
                          <div className="p-12 text-center">
                            <div className="text-6xl mb-4">📋</div>
                            <h3 className="text-xl font-semibold text-gray-900 mb-2">No student transactions found</h3>
                            <p className="text-gray-600">
                              {searchTerm || Object.values(filters).some(f => f !== '')
                                ? 'Try adjusting your search criteria'
                                : 'No student transactions have been created yet'}
                            </p>
                          </div>
                        ) : (
                          <table className="w-full">
                            <thead className="bg-gray-50">
                              <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Student</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Course</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Branch</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Year</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Items</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Payment Method</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                              {paginatedStudentTransactions.map(transaction => (
                                <tr key={transaction._id} className="hover:bg-gray-50 transition-colors">
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex flex-col">
                                      <span className="text-sm font-medium text-gray-900">{transaction.student?.name || transaction.employee?.name || 'N/A'}</span>
                                      <span className="text-xs text-gray-500">{transaction.student?.studentId || transaction.employee?.empNo || ''}</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-900">{(transaction.student?.course || transaction.employee?.department || 'N/A').toUpperCase()}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-900">{(transaction.student?.branch || transaction.employee?.division || 'N/A').toUpperCase()}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-900">{transaction.student?.year ? `Year ${transaction.student.year}` : (transaction.employee ? '-' : 'N/A')}</span>
                                  </td>
                                  <td className="px-6 py-4">
                                    <span className="text-sm text-gray-900">
                                      {transaction.items?.length || 0} item{transaction.items?.length !== 1 ? 's' : ''}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm font-semibold text-gray-900">{formatCurrency(transaction.totalAmount)}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    {transaction.transactionType === 'branch_transfer' || transaction.transactionType === 'college_transfer' ? (
                                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${transaction.isPaid
                                        ? 'bg-green-100 text-green-800'
                                        : 'bg-red-100 text-red-800'
                                        }`}>
                                        {transaction.isPaid ? 'Paid' : 'Unpaid'}
                                      </span>
                                    ) : (
                                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${transaction.paymentMethod === 'cash'
                                        ? 'bg-green-100 text-green-800'
                                        : transaction.paymentMethod === 'online'
                                          ? 'bg-blue-100 text-blue-800'
                                          : transaction.paymentMethod === 'split'
                                            ? 'bg-indigo-100 text-indigo-800'
                                            : 'bg-purple-100 text-purple-800'
                                        }`}>
                                        {transaction.paymentMethod === 'cash' ? 'Cash' : transaction.paymentMethod === 'online' ? 'Online' : transaction.paymentMethod === 'split' ? 'Split' : 'Transfer'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${transaction.isPaid
                                      ? 'bg-green-100 text-green-800'
                                      : 'bg-red-100 text-red-800'
                                      }`}>
                                      {transaction.isPaid ? 'Paid' : 'Unpaid'}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-500">{formatDate(transaction.transactionDate)}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => handleViewDetails(transaction)}
                                        className="flex items-center gap-1 px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                                      >
                                        <Eye size={14} />
                                      </button>
                                      {canEdit && (
                                        <button
                                          onClick={() => handleDelete(transaction._id)}
                                          className="flex items-center gap-1 px-3 py-1 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>

                      {studentTransactions.length > 0 && studentTotalPages > 1 && (
                        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
                          <div className="flex items-center justify-between">
                            <div className="text-sm text-gray-600">
                              Showing <span className="font-medium">{studentStartIndex + 1}</span> to{' '}
                              <span className="font-medium">{Math.min(studentEndIndex, studentTransactions.length)}</span> of{' '}
                              <span className="font-medium">{studentTransactions.length}</span> transactions
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                              >
                                <ChevronLeft size={16} />
                                Previous
                              </button>

                              <div className="flex items-center gap-1">
                                {Array.from({ length: studentTotalPages }, (_, i) => i + 1).map(page => {
                                  if (
                                    page === 1 ||
                                    page === studentTotalPages ||
                                    (page >= currentPage - 1 && page <= currentPage + 1)
                                  ) {
                                    return (
                                      <button
                                        key={page}
                                        onClick={() => setCurrentPage(page)}
                                        className={`px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${currentPage === page
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                                          }`}
                                      >
                                        {page}
                                      </button>
                                    );
                                  } else if (page === currentPage - 2 || page === currentPage + 2) {
                                    return <span key={page} className="px-2 text-gray-500">...</span>;
                                  }
                                  return null;
                                })}
                              </div>

                              <button
                                onClick={() => setCurrentPage(prev => Math.min(studentTotalPages, prev + 1))}
                                disabled={currentPage === studentTotalPages}
                                className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                              >
                                Next
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* College Transfers Table */}
              {(filters.transactionType === '' || filters.transactionType === 'branch_transfer' || filters.transactionType === 'college_transfer') && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="px-6 py-4 border-b border-gray-200 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">College Transfers</h3>
                      <p className="text-sm text-gray-500">Review stock transfers to colleges</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {syncingInBackground ? (
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium rounded-full shadow-xs animate-pulse">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                          <span>Syncing...</span>
                        </div>
                      ) : null}
                      <span className="text-sm text-gray-600 bg-gray-100 px-3 py-1 rounded-full">
                        {branchTransfers.length.toLocaleString()} transfers
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-sm text-gray-600">Show:</label>
                        <select
                          value={itemsPerPage}
                          onChange={(e) => {
                            setItemsPerPage(Number(e.target.value));
                            setBranchTransferPage(1);
                          }}
                          className="px-2 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                          <option value={100}>100</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-16">
                      <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-4"></div>
                      <p className="text-gray-600">Loading transfers...</p>
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        {branchTransfers.length === 0 ? (
                          <div className="p-12 text-center">
                            <div className="text-6xl mb-4">📦</div>
                            <h3 className="text-xl font-semibold text-gray-900 mb-2">No college transfers found</h3>
                            <p className="text-gray-600">
                              {searchTerm || Object.values(filters).some(f => f !== '')
                                ? 'Try adjusting your search criteria'
                                : 'No college transfers have been created yet'}
                            </p>
                          </div>
                        ) : (
                          <table className="w-full">
                            <thead className="bg-gray-50">
                              <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">College</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Location</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Items</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Payment Status</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                              {paginatedBranchTransfers.map(transaction => (
                                <tr key={transaction._id} className="hover:bg-gray-50 transition-colors">
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex flex-col">
                                      <span className="text-sm font-medium text-gray-900">{transaction.collegeTransfer?.collegeName || transaction.branchTransfer?.branchName || 'N/A'}</span>
                                      <span className="text-xs text-gray-500">College Transfer</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-900">{transaction.collegeTransfer?.collegeLocation || transaction.branchTransfer?.branchLocation || 'N/A'}</span>
                                  </td>
                                  <td className="px-6 py-4">
                                    <span className="text-sm text-gray-900">
                                      {transaction.items?.length || 0} item{transaction.items?.length !== 1 ? 's' : ''}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm font-semibold text-gray-900">{formatCurrency(transaction.totalAmount)}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${transaction.isPaid
                                      ? 'bg-green-100 text-green-800'
                                      : 'bg-red-100 text-red-800'
                                      }`}>
                                      {transaction.isPaid ? 'Paid' : 'Unpaid'}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="text-sm text-gray-500">{formatDate(transaction.transactionDate)}</span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => handleViewDetails(transaction)}
                                        className="flex items-center gap-1 px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                                      >
                                        <Eye size={14} />
                                      </button>
                                      {canEdit && (
                                        <button
                                          onClick={() => handleDelete(transaction._id)}
                                          className="flex items-center gap-1 px-3 py-1 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>

                      {branchTransfers.length > 0 && branchTransferTotalPages > 1 && (
                        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
                          <div className="flex items-center justify-between">
                            <div className="text-sm text-gray-600">
                              Showing <span className="font-medium">{branchTransferStartIndex + 1}</span> to{' '}
                              <span className="font-medium">{Math.min(branchTransferEndIndex, branchTransfers.length)}</span> of{' '}
                              <span className="font-medium">{branchTransfers.length}</span> transfers
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setBranchTransferPage(prev => Math.max(1, prev - 1))}
                                disabled={branchTransferPage === 1}
                                className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                              >
                                <ChevronLeft size={16} />
                                Previous
                              </button>

                              <div className="flex items-center gap-1">
                                {Array.from({ length: branchTransferTotalPages }, (_, i) => i + 1).map(page => {
                                  if (
                                    page === 1 ||
                                    page === branchTransferTotalPages ||
                                    (page >= branchTransferPage - 1 && page <= branchTransferPage + 1)
                                  ) {
                                    return (
                                      <button
                                        key={page}
                                        onClick={() => setBranchTransferPage(page)}
                                        className={`px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${branchTransferPage === page
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                                          }`}
                                      >
                                        {page}
                                      </button>
                                    );
                                  } else if (
                                    page === branchTransferPage - 2 ||
                                    page === branchTransferPage + 2
                                  ) {
                                    return (
                                      <span key={page} className="px-2 text-gray-500">
                                        ...
                                      </span>
                                    );
                                  }
                                  return null;
                                })}
                              </div>
                              <button
                                onClick={() => setBranchTransferPage(prev => Math.min(branchTransferTotalPages, prev + 1))}
                                disabled={branchTransferPage === branchTransferTotalPages}
                                className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                              >
                                Next
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
        </div>
      </div>

      {/* Transaction Details Modal */}
      {
        selectedTransaction && (
          <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setSelectedTransaction(null)}>
            <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="p-6 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-2xl font-bold text-gray-900">Transaction Details</h2>
                <button
                  onClick={() => setSelectedTransaction(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={24} />
                </button>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div>
                    <p className="text-sm text-gray-500">Transaction ID</p>
                    <p className="font-semibold">{selectedTransaction.transactionId}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Date</p>
                    <p className="font-semibold">{formatDate(selectedTransaction.transactionDate)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Student Name</p>
                    <p className="font-semibold">{selectedTransaction.student?.name}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Student ID</p>
                    <p className="font-semibold">{selectedTransaction.student?.studentId}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Course</p>
                    <p className="font-semibold">{selectedTransaction.student?.course?.toUpperCase()}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Branch</p>
                    <p className="font-semibold">{selectedTransaction.student?.branch?.toUpperCase() || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Year</p>
                    <p className="font-semibold">{selectedTransaction.student?.year || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Semester</p>
                    <p className="font-semibold">{selectedTransaction.student?.semester || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Payment Method</p>
                    <p className="font-semibold capitalize">{selectedTransaction.paymentMethod}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Payment Status</p>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${selectedTransaction.isPaid
                      ? 'bg-green-100 text-green-800'
                      : 'bg-red-100 text-red-800'
                      }`}>
                      {selectedTransaction.isPaid ? 'Paid' : 'Unpaid'}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Total Amount</p>
                    <p className="font-semibold text-lg">{formatCurrency(selectedTransaction.totalAmount)}</p>
                  </div>
                </div>

                <div className="mb-6">
                  <h3 className="text-lg font-semibold mb-3">Items</h3>
                  <table className="w-full border-collapse">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Item Name</th>
                        <th className="px-4 py-2 text-center text-sm font-medium text-gray-700">Quantity</th>
                        <th className="px-4 py-2 text-right text-sm font-medium text-gray-700">Unit Price</th>
                        <th className="px-4 py-2 text-right text-sm font-medium text-gray-700">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedTransaction.items?.map((item, idx) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="px-4 py-2">{item.name}</td>
                          <td className="px-4 py-2 text-center">{item.quantity}</td>
                          <td className="px-4 py-2 text-right">{formatCurrency(item.price)}</td>
                          <td className="px-4 py-2 text-right font-semibold">{formatCurrency(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedTransaction.remarks && (
                  <div className="mb-6">
                    <p className="text-sm text-gray-500 mb-1">Remarks</p>
                    <p className="text-gray-900">{selectedTransaction.remarks}</p>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setSelectedTransaction(null)}
                    className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      }

      <GenerateReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        isSuperAdmin={isSuperAdmin}
        colleges={colleges}
        selectedCollege={selectedCollege}
        selectedCollegeData={selectedCollegeData}
        courseOptions={courseOptions}
        academicCourses={academicCourses}
        transactions={transactions}
        products={products}
        academicKits={academicKits}
        vendors={vendors}
        receiptSettings={receiptSettings}
        availableCategories={availableCategories}
        calculateDayEndSales={calculateDayEndSales}
        fetchProducts={fetchProducts}
        fetchAcademicKits={fetchAcademicKits}
      />
    </div>
  );
};

export default TransactionsReport;
