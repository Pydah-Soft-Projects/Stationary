import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { apiUrl } from '../../utils/api';
import { hasFullAccess } from '../../utils/permissions';

export const getTodayDate = () => {
  const today = new Date();
  return today.toISOString().split('T')[0];
};

export const formatDate = (dateString) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatCurrency = (amount) => `₹${Number(amount).toFixed(2)}`;

export const formatCurrencyForPDF = (amount) => `Rs ${Number(amount || 0).toFixed(2)}`;

const createInitialReportsStore = () => ({
  userId: null,
  transactions: [],
  loading: false,
  fetchError: null,
  colleges: [],
  selectedCollege: '',
  selectedCollegeData: null,
  courses: [],
  academicCourses: [],
  courseIdToNameMap: {},
  receiptSettings: {
    receiptHeader: 'PYDAH COLLEGE OF ENGINEERING',
    receiptSubheader: 'Stationery Management System',
  },
  vendors: [],
  stockEntries: [],
  stockEntriesLoading: false,
  products: [],
  academicKits: [],
  productsLoading: false,
  allTransactionsLoaded: false,
  syncingInBackground: false,
  totalTransactionsCount: 0,
  loadedTransactionsCount: 0,
  activeFetchId: 0,
  inFlightTxKey: null,
  fetchedTxScope: null,
  loadedMasterFlags: {
    colleges: false,
    settings: false,
    vendors: false,
    studentsCollegeId: null,
    productsKey: null,
    academicKits: false,
    stockEntriesCollegeId: null,
  },
});

let reportsStore = createInitialReportsStore();
const storeListeners = new Set();

const notifyReportsStore = () => {
  storeListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener errors from unmounted components
    }
  });
};

const hasServerTransactionFilters = (txFilters = {}) =>
  Boolean(
    txFilters.course ||
    txFilters.branch ||
    txFilters.year ||
    txFilters.studentId ||
    txFilters.transactionType ||
    txFilters.paymentMethod ||
    (txFilters.isPaid !== undefined && txFilters.isPaid !== '')
  );

const buildTxRequestKey = (collegeId, txFilters = {}) =>
  JSON.stringify({
    collegeId: collegeId || '',
    course: txFilters.course || '',
    branch: txFilters.branch || '',
    year: txFilters.year || '',
    studentId: txFilters.studentId || '',
    transactionType: txFilters.transactionType || '',
    paymentMethod: txFilters.paymentMethod || '',
    isPaid: txFilters.isPaid !== undefined && txFilters.isPaid !== '' ? String(txFilters.isPaid) : '',
    startDate: txFilters.startDate || '',
    endDate: txFilters.endDate || '',
  });

const isTxScopeCovered = (scope, txFilters = {}, collegeId = '') => {
  if (!scope) return false;
  if ((scope.collegeId || '') !== (collegeId || '')) return false;
  if (scope.hasServerFilters || hasServerTransactionFilters(txFilters)) return false;

  if (scope.isFullLoad) return true;

  const reqStart = txFilters.startDate || '';
  const reqEnd = txFilters.endDate || '';
  if (!reqStart) return false;

  const startCovered = Boolean(scope.startDate && reqStart >= scope.startDate);
  if (!startCovered) return false;

  if (!scope.endDate && !reqEnd) return true;
  if (!scope.endDate && reqEnd) return true;
  if (scope.endDate && reqEnd && reqEnd <= scope.endDate) return true;
  return false;
};

export const useReportsData = (currentUser, { autoFetchTransactions = true, autoFetchStock = true } = {}) => {
  const [, setStoreTick] = useState(0);

  useEffect(() => {
    const handleStoreUpdate = () => setStoreTick((tick) => tick + 1);
    storeListeners.add(handleStoreUpdate);
    return () => {
      storeListeners.delete(handleStoreUpdate);
    };
  }, []);

  const currentUserId = currentUser?._id || currentUser?.id || null;
  if (reportsStore.userId !== currentUserId) {
    reportsStore = createInitialReportsStore();
    reportsStore.userId = currentUserId;
  }

  const isSuperAdmin = currentUser?.role === 'Administrator';
  const canEdit = isSuperAdmin || [
    'reports-daily',
    'reports-monthly',
    'reports-stock',
    'transactions',
  ].some((key) => hasFullAccess(currentUser?.permissions || [], key));

  if (!isSuperAdmin && currentUser?.assignedCollege) {
    const assignedId = typeof currentUser.assignedCollege === 'object'
      ? currentUser.assignedCollege._id
      : currentUser.assignedCollege;
    if (assignedId && !reportsStore.selectedCollege) {
      reportsStore.selectedCollege = assignedId;
    }
  }

  const prevCollegeRef = useRef(reportsStore.selectedCollege);

  const setTransactions = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(reportsStore.transactions) : updater;
    reportsStore.transactions = Array.isArray(next) ? next : [];
    notifyReportsStore();
  }, []);

  const setSelectedCollege = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(reportsStore.selectedCollege) : updater;
    const normalized = next || '';
    if (reportsStore.selectedCollege === normalized) return;
    reportsStore.selectedCollege = normalized;
    reportsStore.selectedCollegeData = normalized
      ? (reportsStore.colleges.find((c) => c._id === normalized) || null)
      : null;
    reportsStore.allTransactionsLoaded = false;
    reportsStore.fetchedTxScope = null;
    reportsStore.inFlightTxKey = null;
    notifyReportsStore();
  }, []);

  const fetchColleges = useCallback(async ({ force = false } = {}) => {
    if (!force && reportsStore.loadedMasterFlags.colleges) return;
    try {
      const res = await fetch(apiUrl('/api/stock-transfers/colleges?activeOnly=true'));
      if (res.ok) {
        const data = await res.json();
        reportsStore.colleges = Array.isArray(data) ? data : [];
        reportsStore.loadedMasterFlags.colleges = true;
        if (reportsStore.selectedCollege) {
          reportsStore.selectedCollegeData =
            reportsStore.colleges.find((c) => c._id === reportsStore.selectedCollege) || null;
        }
        notifyReportsStore();
      }
    } catch (err) {
      console.error('Error fetching colleges:', err);
    }
  }, []);

  const fetchSettings = useCallback(async ({ force = false } = {}) => {
    if (!force && reportsStore.loadedMasterFlags.settings) return;
    try {
      const response = await fetch(apiUrl('/api/settings'));
      if (response.ok) {
        const data = await response.json();
        reportsStore.receiptSettings = {
          receiptHeader: data.receiptHeader || 'PYDAH COLLEGE OF ENGINEERING',
          receiptSubheader: data.receiptSubheader || 'Stationery Management System',
        };
        reportsStore.loadedMasterFlags.settings = true;
        notifyReportsStore();
      }
    } catch (error) {
      console.warn('Failed to load receipt settings:', error.message || error);
    }
  }, []);

  const fetchVendors = useCallback(async ({ force = false } = {}) => {
    if (!force && reportsStore.loadedMasterFlags.vendors) return;
    try {
      const response = await fetch(apiUrl('/api/vendors'));
      if (response.ok) {
        const data = await response.json();
        reportsStore.vendors = Array.isArray(data) ? data : [];
        reportsStore.loadedMasterFlags.vendors = true;
        notifyReportsStore();
      }
    } catch (error) {
      console.error('Error fetching vendors:', error);
    }
  }, []);

  const fetchStockEntries = useCallback(async ({ force = false } = {}) => {
    const collegeKey = reportsStore.selectedCollege || '';
    if (!force && reportsStore.loadedMasterFlags.stockEntriesCollegeId === collegeKey) return;
    try {
      reportsStore.stockEntriesLoading = true;
      notifyReportsStore();
      const queryParams = new URLSearchParams();
      if (collegeKey) queryParams.append('college', collegeKey);
      const response = await fetch(apiUrl(`/api/stock-entries?${queryParams.toString()}`));
      if (response.ok) {
        const data = await response.json();
        reportsStore.stockEntries = Array.isArray(data) ? data : [];
        reportsStore.loadedMasterFlags.stockEntriesCollegeId = collegeKey;
      }
    } catch (error) {
      console.error('Error fetching stock entries:', error);
    } finally {
      reportsStore.stockEntriesLoading = false;
      notifyReportsStore();
    }
  }, []);

  const fetchProducts = useCallback(async (type = 'academic', overrideCollegeId = '', { force = false } = {}) => {
    const colId = overrideCollegeId || reportsStore.selectedCollege || '';
    const productsKey = `${type}:${colId}`;
    if (!force && reportsStore.loadedMasterFlags.productsKey === productsKey) return;
    try {
      reportsStore.productsLoading = true;
      notifyReportsStore();
      const isGeneral = type === 'distribute';
      let url;
      if (isGeneral) {
        const queryParams = new URLSearchParams();
        if (colId) queryParams.append('collegeId', colId);
        url = apiUrl(`/api/general-products?${queryParams.toString()}`);
      } else {
        url = colId
          ? apiUrl(`/api/stock-transfers/colleges/${colId}/stock`)
          : apiUrl('/api/products');
      }

      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        let productsData = [];
        if (isGeneral) {
          productsData = Array.isArray(data) ? data : [];
        } else if (colId) {
          productsData = (data.stock || []).map((item) => ({
            ...item.product,
            stock: item.quantity,
          }));
        } else {
          productsData = Array.isArray(data) ? data : [];
        }
        reportsStore.products = productsData;
        reportsStore.loadedMasterFlags.productsKey = productsKey;
      }
    } catch (error) {
      console.error('Error fetching products:', error);
    } finally {
      reportsStore.productsLoading = false;
      notifyReportsStore();
    }
  }, []);

  const fetchAcademicKits = useCallback(async ({ force = false } = {}) => {
    if (!force && reportsStore.loadedMasterFlags.academicKits) return;
    try {
      const res = await fetch(apiUrl('/api/products'));
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          reportsStore.academicKits = data.filter((p) => p && p.isSet);
          reportsStore.loadedMasterFlags.academicKits = true;
          notifyReportsStore();
        }
      }
    } catch (err) {
      console.warn('Failed to fetch academic kits:', err);
    }
  }, []);

  const fetchStudents = useCallback(async ({ force = false } = {}) => {
    const collegeKey = reportsStore.selectedCollege || '';
    if (!force && reportsStore.loadedMasterFlags.studentsCollegeId === collegeKey) return;
    try {
      const courseMap = new Map();
      const idMap = {};

      try {
        const response = await fetch(apiUrl('/api/sql/academic/courses'));
        if (response.ok) {
          const academicCoursesData = await response.json();
          if (Array.isArray(academicCoursesData)) {
            reportsStore.academicCourses = academicCoursesData;
            academicCoursesData.forEach((c) => {
              const name = typeof c === 'string' ? c : (c?.displayName || c?.name);
              if (name && typeof name === 'string' && name.trim()) {
                const trimmed = name.trim();
                if (!/^\d+$/.test(trimmed)) {
                  const normalized = trimmed.toLowerCase();
                  if (!courseMap.has(normalized)) {
                    courseMap.set(normalized, trimmed);
                  }
                  if (c?.id !== undefined && c?.id !== null) {
                    idMap[String(c.id)] = trimmed;
                  }
                }
              }
            });
          }
        }
      } catch (err) {
        console.warn('Error fetching academic courses:', err);
      }

      if (courseMap.size === 0) {
        try {
          const response = await fetch(apiUrl('/api/sql/students'));
          if (response.ok) {
            const data = await response.json();
            const studentsList = Array.isArray(data) ? data : (data.students || data.rows || []);
            studentsList.forEach((student) => {
              if (student && student.course && typeof student.course === 'string') {
                let courseName = student.course.trim();
                if (/^diploma\s+in\s+/i.test(courseName)) {
                  courseName = 'DIPLOMA';
                }
                const lower = courseName.toLowerCase();
                const nonAcademic = ['n/a', 'na', 'general', 'null', 'undefined', 'admin office', 'admissions cell', 'office'];
                if (courseName && !/^\d+$/.test(courseName) && !nonAcademic.includes(lower)) {
                  if (!courseMap.has(lower)) {
                    courseMap.set(lower, courseName);
                  }
                }
              }
            });
          }
        } catch (err) {
          console.warn('Error fetching students:', err);
        }
      }

      reportsStore.courses = Array.from(courseMap.values());
      reportsStore.courseIdToNameMap = idMap;
      reportsStore.loadedMasterFlags.studentsCollegeId = collegeKey;
      notifyReportsStore();
    } catch (error) {
      console.error('Error fetching students and courses:', error);
    }
  }, []);

  const fetchTransactions = useCallback(async (txFilters = {}, { force = true } = {}) => {
    const collegeId = reportsStore.selectedCollege || '';
    const requestKey = buildTxRequestKey(collegeId, txFilters);
    const hasFilters = hasServerTransactionFilters(txFilters);

    if (!force) {
      if (reportsStore.allTransactionsLoaded && isTxScopeCovered(reportsStore.fetchedTxScope, txFilters, collegeId)) {
        return;
      }
      if (reportsStore.inFlightTxKey === requestKey) {
        return;
      }
      if (
        reportsStore.inFlightTxKey === buildTxRequestKey(collegeId, {}) &&
        !hasFilters
      ) {
        return;
      }
    }

    const fetchId = ++reportsStore.activeFetchId;
    reportsStore.inFlightTxKey = requestKey;
    const isUpgradingInBackground = !force && reportsStore.transactions.length > 0 && !hasFilters;

    try {
      if (isUpgradingInBackground) {
        reportsStore.loading = false;
        reportsStore.syncingInBackground = true;
      } else {
        reportsStore.loading = true;
        reportsStore.syncingInBackground = false;
      }
      reportsStore.fetchError = null;
      notifyReportsStore();

      const baseParams = new URLSearchParams();
      if (txFilters.course) baseParams.append('course', txFilters.course);
      if (txFilters.branch) baseParams.append('branch', txFilters.branch);
      if (txFilters.year) baseParams.append('year', txFilters.year);
      if (txFilters.studentId) baseParams.append('studentId', txFilters.studentId);
      if (txFilters.transactionType) baseParams.append('transactionType', txFilters.transactionType);
      if (txFilters.paymentMethod) baseParams.append('paymentMethod', txFilters.paymentMethod);
      if (txFilters.isPaid !== undefined && txFilters.isPaid !== '') baseParams.append('isPaid', txFilters.isPaid);
      if (txFilters.startDate) baseParams.append('startDate', txFilters.startDate);
      if (txFilters.endDate) baseParams.append('endDate', txFilters.endDate);
      if (collegeId) baseParams.append('collegeId', collegeId);

      const batch1Params = new URLSearchParams(baseParams);
      batch1Params.append('chunked', 'true');
      batch1Params.append('limit', '2000');
      batch1Params.append('skip', '0');

      const response = await fetch(apiUrl(`/api/transactions?${batch1Params.toString()}`));
      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }

      if (reportsStore.activeFetchId !== fetchId) return;

      const data = await response.json();
      const firstBatch = Array.isArray(data) ? data : (data.transactions || []);
      const totalCount = typeof data.total === 'number' ? data.total : firstBatch.length;
      const hasMore = Boolean(data.hasMore);

      let filteredFirstBatch = firstBatch;
      if (txFilters.startDate || txFilters.endDate) {
        filteredFirstBatch = firstBatch.filter((transaction) => {
          const transDate = new Date(transaction.transactionDate);
          if (txFilters.startDate) {
            const start = new Date(txFilters.startDate.includes('T') ? txFilters.startDate : `${txFilters.startDate}T00:00:00`);
            if (transDate < start) return false;
          }
          if (txFilters.endDate) {
            const end = new Date(txFilters.endDate.includes('T') ? txFilters.endDate : `${txFilters.endDate}T23:59:59.999`);
            if (transDate > end) return false;
          }
          return true;
        });
      }

      reportsStore.transactions = filteredFirstBatch;
      reportsStore.loadedTransactionsCount = firstBatch.length;
      reportsStore.totalTransactionsCount = totalCount;
      reportsStore.loading = false;

      if (!hasMore || firstBatch.length >= totalCount) {
        reportsStore.allTransactionsLoaded = true;
        reportsStore.syncingInBackground = false;
        reportsStore.inFlightTxKey = null;
        reportsStore.fetchedTxScope = {
          collegeId,
          startDate: txFilters.startDate || '',
          endDate: txFilters.endDate || '',
          isFullLoad: !txFilters.startDate && !txFilters.endDate && !hasFilters,
          hasServerFilters: hasFilters,
        };
        notifyReportsStore();
        return;
      }

      reportsStore.allTransactionsLoaded = false;
      reportsStore.syncingInBackground = true;
      notifyReportsStore();

      const remainingOffsets = [];
      for (let offset = 2000; offset < totalCount; offset += 2000) {
        remainingOffsets.push(offset);
      }

      let nextIndex = 0;
      const CONCURRENCY = 2;

      const fetchWorker = async () => {
        while (nextIndex < remainingOffsets.length) {
          if (reportsStore.activeFetchId !== fetchId) return;
          const currentOffset = remainingOffsets[nextIndex++];

          const chunkParams = new URLSearchParams(baseParams);
          chunkParams.append('chunked', 'true');
          chunkParams.append('limit', '2000');
          chunkParams.append('skip', String(currentOffset));

          try {
            const chunkRes = await fetch(apiUrl(`/api/transactions?${chunkParams.toString()}`));
            if (!chunkRes.ok) continue;
            if (reportsStore.activeFetchId !== fetchId) return;

            const chunkData = await chunkRes.json();
            const chunkList = Array.isArray(chunkData) ? chunkData : (chunkData.transactions || []);

            let filteredChunk = chunkList;
            if (txFilters.startDate || txFilters.endDate) {
              filteredChunk = chunkList.filter((transaction) => {
                const transDate = new Date(transaction.transactionDate);
                if (txFilters.startDate) {
                  const start = new Date(txFilters.startDate.includes('T') ? txFilters.startDate : `${txFilters.startDate}T00:00:00`);
                  if (transDate < start) return false;
                }
                if (txFilters.endDate) {
                  const end = new Date(txFilters.endDate.includes('T') ? txFilters.endDate : `${txFilters.endDate}T23:59:59.999`);
                  if (transDate > end) return false;
                }
                return true;
              });
            }

            if (filteredChunk.length > 0) {
              const existingIds = new Set(reportsStore.transactions.map((t) => t._id));
              const uniqueNew = filteredChunk.filter((t) => !existingIds.has(t._id));
              if (uniqueNew.length > 0) {
                const merged = [...reportsStore.transactions, ...uniqueNew];
                merged.sort((a, b) => new Date(b.transactionDate || b.createdAt) - new Date(a.transactionDate || a.createdAt));
                reportsStore.transactions = merged;
              }
            }

            reportsStore.loadedTransactionsCount = Math.min(totalCount, reportsStore.loadedTransactionsCount + chunkList.length);
            notifyReportsStore();
          } catch (chunkErr) {
            console.warn(`Failed to fetch chunk at offset ${currentOffset}:`, chunkErr);
          }
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, remainingOffsets.length) }, () => fetchWorker());
      await Promise.all(workers);

      if (reportsStore.activeFetchId === fetchId) {
        reportsStore.syncingInBackground = false;
        reportsStore.allTransactionsLoaded = true;
        reportsStore.inFlightTxKey = null;
        reportsStore.fetchedTxScope = {
          collegeId,
          startDate: txFilters.startDate || '',
          endDate: txFilters.endDate || '',
          isFullLoad: !txFilters.startDate && !txFilters.endDate && !hasFilters,
          hasServerFilters: hasFilters,
        };
        notifyReportsStore();
      }
    } catch (error) {
      if (reportsStore.activeFetchId === fetchId) {
        console.error('Error fetching transactions:', error);
        reportsStore.fetchError = error.message || 'Failed to load transactions';
        reportsStore.loading = false;
        reportsStore.syncingInBackground = false;
        reportsStore.inFlightTxKey = null;
        notifyReportsStore();
      }
    }
  }, []);

  useEffect(() => {
    fetchColleges({ force: false });
    if (autoFetchTransactions) fetchTransactions({}, { force: false });
    fetchStudents({ force: false });
    fetchVendors({ force: false });
    fetchSettings({ force: false });
    if (autoFetchStock) fetchStockEntries({ force: false });
    fetchProducts('academic', '', { force: false });
    fetchAcademicKits({ force: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (prevCollegeRef.current === reportsStore.selectedCollege) return;
    prevCollegeRef.current = reportsStore.selectedCollege;

    if (autoFetchTransactions) fetchTransactions({}, { force: true });
    if (autoFetchStock) fetchStockEntries({ force: true });
    fetchProducts('academic', '', { force: true });
    fetchStudents({ force: true });
  }, [reportsStore.selectedCollege, autoFetchTransactions, autoFetchStock, fetchTransactions, fetchStockEntries, fetchProducts, fetchStudents]);

  const availableCategories = useMemo(() => {
    const categories = new Set(reportsStore.products.map((p) => p.category).filter(Boolean));
    return Array.from(categories).sort();
  }, [reportsStore.products]);

  const courseOptions = useMemo(() => {
    const normalizedMap = new Map();

    const addValidCourse = (raw) => {
      if (!raw) return;
      let val = typeof raw === 'object' ? (raw?.displayName || raw?.name) : String(raw);
      if (typeof val !== 'string') return;
      val = val.trim();
      if (!val) return;

      if (/^\d+$/.test(val)) {
        if (reportsStore.courseIdToNameMap && reportsStore.courseIdToNameMap[val]) {
          val = reportsStore.courseIdToNameMap[val];
        } else {
          return;
        }
      }
      if (/^\d+$/.test(val)) return;

      const lower = val.toLowerCase();
      const nonAcademic = [
        'admin office', 'admissions cell', 'office', 'central office',
        'n/a', 'na', 'general', 'null', 'undefined', 'all',
      ];
      if (nonAcademic.includes(lower)) return;

      if (/^diploma\s+in\s+/i.test(val)) {
        val = 'DIPLOMA';
      }

      const key = val.toLowerCase();
      if (!normalizedMap.has(key)) {
        normalizedMap.set(key, val);
      }
    };

    (reportsStore.courses || []).forEach(addValidCourse);
    (reportsStore.colleges || []).forEach((col) => (col?.courses || []).forEach(addValidCourse));
    (reportsStore.transactions || []).forEach((t) => {
      if (t.student?.course) addValidCourse(t.student.course);
    });

    return Array.from(normalizedMap.values()).sort((a, b) => a.localeCompare(b));
  }, [reportsStore.courses, reportsStore.colleges, reportsStore.transactions, reportsStore.courseIdToNameMap]);

  const getReportDate = useCallback((transaction) => {
    const isTransfer = transaction.transactionType === 'college_transfer' || transaction.transactionType === 'branch_transfer';
    const dateVal = isTransfer && transaction.transferDate ? transaction.transferDate : transaction.transactionDate;
    return new Date(dateVal);
  }, []);

  const getItemPaymentSplit = useCallback((transaction, quantity) => {
    if (!transaction.isPaid) {
      return { cashQty: 0, onlineQty: 0 };
    }
    const method = (transaction.paymentMethod || '').toLowerCase();
    if (method === 'cash') {
      return { cashQty: quantity, onlineQty: 0 };
    }
    const isOnline = (m) => ['online', 'gpay', 'phonepe', 'net banking'].includes((m || '').toLowerCase());
    if (isOnline(method)) {
      return { cashQty: 0, onlineQty: quantity };
    }
    if (method === 'split') {
      const totalAmount = transaction.totalAmount || 0;
      if (totalAmount > 0) {
        const cashAmount = transaction.cashAmount || 0;
        const cashQty = Math.min(quantity, Math.round((quantity * cashAmount) / totalAmount));
        const onlineQty = Math.max(0, quantity - cashQty);
        return { cashQty, onlineQty };
      }
    }
    return { cashQty: 0, onlineQty: 0 };
  }, []);

  const calculateDayEndSales = useCallback((txList) => {
    const revenueTransactions = txList;
    const itemsTransactions = (txList || []).filter((t) =>
      (t.transactionType === 'student' || t.transactionType === 'employee' || !t.transactionType) &&
      t.isPaid
    );

    const itemsSoldMap = new Map();
    itemsTransactions.forEach((transaction) => {
      if (transaction.items && Array.isArray(transaction.items)) {
        transaction.items.forEach((item) => {
          const setQuantity = Number(item.quantity) || 0;
          const setComponents = Array.isArray(item.setComponents) ? item.setComponents : [];
          const isSet = item.isSet || setComponents.length > 0;

          if (isSet && setComponents.length > 0) {
            setComponents.forEach((component) => {
              const componentName = component.name || component.productNameSnapshot || 'N/A';
              const componentQty = Number(component.quantity) || 1;
              const totalQuantity = componentQty * setQuantity;
              itemsSoldMap.set(componentName, (itemsSoldMap.get(componentName) || 0) + totalQuantity);
            });
          } else {
            const itemName = item.name || 'N/A';
            itemsSoldMap.set(itemName, (itemsSoldMap.get(itemName) || 0) + setQuantity);
          }
        });
      }
    });

    const itemsSold = Array.from(itemsSoldMap.entries())
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity);

    const totalAmount = revenueTransactions.reduce((sum, t) => sum + (t.totalAmount || 0), 0);
    const regularTransactions = revenueTransactions.filter((t) => !t.transactionType || t.transactionType === 'student' || t.transactionType === 'employee');
    const isOnline = (method) => ['online', 'gpay', 'phonepe', 'net banking'].includes((method || '').toLowerCase());

    const cashAmount = regularTransactions.filter((t) => t.isPaid).reduce((sum, t) => {
      const method = (t.paymentMethod || '').toLowerCase();
      if (method === 'cash') return sum + (t.totalAmount || 0);
      if (method === 'split') return sum + (t.cashAmount || 0);
      return sum;
    }, 0);

    const onlineAmount = regularTransactions.filter((t) => t.isPaid).reduce((sum, t) => {
      const method = (t.paymentMethod || '').toLowerCase();
      if (isOnline(method)) return sum + (t.totalAmount || 0);
      if (method === 'split') return sum + (t.onlineAmount || 0);
      return sum;
    }, 0);

    const totalItemsSold = itemsSold.reduce((sum, item) => sum + item.quantity, 0);

    return {
      itemsSold,
      statistics: {
        totalTransactions: revenueTransactions.length,
        totalAmount,
        cashAmount,
        onlineAmount,
        totalItemsSold,
      },
    };
  }, []);

  return {
    isSuperAdmin,
    canEdit,
    transactions: reportsStore.transactions,
    setTransactions,
    loading: reportsStore.loading,
    fetchError: reportsStore.fetchError,
    colleges: reportsStore.colleges,
    selectedCollege: reportsStore.selectedCollege,
    setSelectedCollege,
    selectedCollegeData: reportsStore.selectedCollegeData,
    courses: reportsStore.courses,
    academicCourses: reportsStore.academicCourses,
    courseOptions,
    receiptSettings: reportsStore.receiptSettings,
    vendors: reportsStore.vendors,
    stockEntries: reportsStore.stockEntries,
    stockEntriesLoading: reportsStore.stockEntriesLoading,
    products: reportsStore.products,
    academicKits: reportsStore.academicKits,
    productsLoading: reportsStore.productsLoading,
    availableCategories,
    allTransactionsLoaded: reportsStore.allTransactionsLoaded,
    syncingInBackground: reportsStore.syncingInBackground,
    totalTransactionsCount: reportsStore.totalTransactionsCount,
    loadedTransactionsCount: reportsStore.loadedTransactionsCount,
    fetchTransactions,
    fetchStockEntries,
    fetchProducts,
    fetchAcademicKits,
    getReportDate,
    getItemPaymentSplit,
    calculateDayEndSales,
  };
};
