import { useState, useEffect, useMemo, useRef } from 'react';
import { X, Receipt, Package, Building2, Calendar, Download, Printer, Loader2 } from 'lucide-react';
import { apiUrl } from '../../utils/api';
import { normalizeAcademicYearLabel, getDefaultAcademicYear } from '../../utils/academicYears';
import jsPDF from 'jspdf';
import { useReactToPrint } from 'react-to-print';
import { getTodayDate, formatDate, formatCurrency, formatCurrencyForPDF } from './useReportsData';

const GenerateReportModal = ({
  isOpen,
  onClose,
  isSuperAdmin,
  colleges,
  selectedCollege,
  selectedCollegeData,
  courseOptions,
  academicCourses,
  transactions,
  products,
  academicKits,
  vendors,
  receiptSettings,
  availableCategories,
  calculateDayEndSales,
  fetchProducts,
  fetchAcademicKits,
}) => {
  const [reportType, setReportType] = useState(''); // 'day-end', 'stock', 'vendor-purchase'
  const [generatingPDF, setGeneratingPDF] = useState(false);
  const [showSalesSummaryPrint, setShowSalesSummaryPrint] = useState(false);
  const [salesSummaryData, setSalesSummaryData] = useState(null);
  const salesSummaryPrintRef = useRef(null);

  const [reportFilters, setReportFilters] = useState({
    academicYear: '',
    course: '',
    branch: '',
    year: '',
    semester: '',
    selectedKits: [],
    paymentMethod: '',
    isPaid: '',
    startDate: getTodayDate(),
    endDate: getTodayDate(),
    includeItems: false,
    includeSummary: true,
    onlyStatistics: false,
    includeDayEndSales: false,
    collegeId: '',
    productCategory: '',
    stockType: 'academic',
    vendor: '',
  });

  useEffect(() => {
    if (isOpen) {
      setReportFilters(prev => ({
        ...prev,
        collegeId: selectedCollege || '',
      }));
    }
  }, [isOpen, selectedCollege]);

  useEffect(() => {
    if (isOpen && (reportType === 'stock' || reportType === 'day-end' || reportType === 'vendor-purchase')) {
      fetchProducts(reportFilters.stockType, reportFilters.collegeId);
    }
    if (isOpen && reportType === 'day-end' && academicKits.length === 0) {
      fetchAcademicKits();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportFilters.stockType, reportType, isOpen]);

  const reportBranchOptions = useMemo(() => {
    const branchMap = new Map();
    const activeCourseFilter = reportFilters.course ? reportFilters.course.trim().toLowerCase() : '';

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
  }, [academicCourses, transactions, reportFilters.course]);

  const reportYearOptions = useMemo(() => {
    const yearSet = new Set([1, 2, 3, 4]);
    const activeCourseFilter = reportFilters.course ? reportFilters.course.trim().toLowerCase() : '';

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
  }, [academicCourses, transactions, reportFilters.course]);

  const reportSemesterOptions = useMemo(() => {
    const semSet = new Set([1, 2]);
    const activeCourseFilter = reportFilters.course ? reportFilters.course.trim().toLowerCase() : '';

    (academicCourses || []).forEach(c => {
      const cName = typeof c === 'string' ? c : (c?.displayName || c?.name);
      if (cName && typeof cName === 'string') {
        let name = cName.trim();
        if (/^diploma\s+in\s+/i.test(name)) name = 'DIPLOMA';
        const lower = name.toLowerCase();
        const isMatch = !activeCourseFilter || lower === activeCourseFilter || lower.startsWith(activeCourseFilter + ' in');
        if (isMatch) {
          (c.semesters || []).forEach(sem => {
            const num = Number(sem);
            if (!Number.isNaN(num) && num > 0) semSet.add(num);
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
        if (isMatch && s.semester) {
          const num = Number(s.semester);
          if (!Number.isNaN(num) && num > 0) semSet.add(num);
        }
      }
    });

    return Array.from(semSet).filter(s => !Number.isNaN(s) && s > 0).sort((a, b) => a - b);
  }, [academicCourses, transactions, reportFilters.course]);

  const currentAcademicYear = useMemo(() => getDefaultAcademicYear(), []);

  const reportAcademicYearOptions = useMemo(() => {
    const aySet = new Set();
    (academicKits || []).forEach(p => {
      if (Array.isArray(p?.academicYears)) {
        p.academicYears.forEach(ay => {
          const norm = normalizeAcademicYearLabel(ay);
          if (norm) aySet.add(norm);
        });
      }
    });
    return Array.from(aySet).sort();
  }, [academicKits]);

  const reportKitOptions = useMemo(() => {
    const normAlnum = (val) => String(val || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const selectedAcademicYearNorm = reportFilters.academicYear ? normalizeAcademicYearLabel(reportFilters.academicYear) : '';
    const selectedCourseNorm = normAlnum(reportFilters.course);
    const selectedBranchNorm = normAlnum(reportFilters.branch);
    const selectedYearNum = reportFilters.year ? Number(reportFilters.year) : null;
    const selectedSemNum = reportFilters.semester ? Number(reportFilters.semester) : null;

    return (academicKits || [])
      .filter(p => {
        if (!p || !p.isSet) return false;

        if (selectedAcademicYearNorm) {
          const pAcademicYears = (Array.isArray(p.academicYears) ? p.academicYears : [])
            .map(ay => normalizeAcademicYearLabel(ay))
            .filter(Boolean);
          if (!pAcademicYears.includes(selectedAcademicYearNorm)) return false;
        }

        if (selectedCourseNorm && p.forCourse) {
          const pCourseNorm = normAlnum(p.forCourse);
          const courseMatch = pCourseNorm === selectedCourseNorm ||
            (selectedCourseNorm === 'diploma' && pCourseNorm.startsWith('diploma'));
          if (!courseMatch) return false;
        }

        if (selectedBranchNorm) {
          const pBranches = (Array.isArray(p.branch) ? p.branch : (p.branch ? [p.branch] : []))
            .map(normAlnum)
            .filter(Boolean);
          if (pBranches.length > 0 && !pBranches.includes(selectedBranchNorm)) return false;
        }

        if (selectedYearNum && !Number.isNaN(selectedYearNum)) {
          const pYears = Array.isArray(p.years) && p.years.length > 0
            ? p.years.map(Number).filter(n => !Number.isNaN(n) && n > 0)
            : (Number(p.year) > 0 ? [Number(p.year)] : []);
          if (pYears.length > 0 && !pYears.includes(selectedYearNum)) return false;
        }

        if (selectedSemNum && !Number.isNaN(selectedSemNum)) {
          const pSems = Array.isArray(p.semesters)
            ? p.semesters.map(Number).filter(n => !Number.isNaN(n))
            : [];
          const perYearSem = selectedSemNum > 2 ? ((selectedSemNum - 1) % 2) + 1 : selectedSemNum;
          if (pSems.length > 0 && !pSems.includes(selectedSemNum) && !pSems.includes(perYearSem)) return false;
        }

        return true;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [academicKits, reportFilters.academicYear, reportFilters.course, reportFilters.branch, reportFilters.year, reportFilters.semester]);

  const generateDayEndReport = async (transactions) => {
    // Filter transactions by date range if specified
    let filteredTransactions = transactions;
    if (reportFilters.startDate || reportFilters.endDate) {
      filteredTransactions = transactions.filter(transaction => {
        const transDate = new Date(transaction.transactionDate);
        if (reportFilters.startDate) {
          const start = new Date(reportFilters.startDate.includes('T') ? reportFilters.startDate : `${reportFilters.startDate}T00:00:00`);
          if (transDate < start) return false;
        }
        if (reportFilters.endDate) {
          const end = new Date(reportFilters.endDate.includes('T') ? reportFilters.endDate : `${reportFilters.endDate}T23:59:59.999`);
          if (transDate > end) return false;
        }
        return true;
      });
    }

    const isGeneral = reportFilters.stockType === 'distribute';

    if (!isGeneral) {
      if (reportFilters.branch) {
        filteredTransactions = filteredTransactions.filter(t => (t.student?.branch || '').trim().toLowerCase() === reportFilters.branch.trim().toLowerCase());
      }
      if (reportFilters.year) {
        filteredTransactions = filteredTransactions.filter(t => String(t.student?.year || '').trim() === String(reportFilters.year).trim());
      }
      if (reportFilters.semester) {
        filteredTransactions = filteredTransactions.filter(t => String(t.student?.semester || '').trim() === String(reportFilters.semester).trim());
      }
    }

    // Revenue: exclude transfers as per user requirement for PDF reports
    const revenueTransactions = filteredTransactions.filter(t => {
      const isTransfer = t.transactionType === 'college_transfer' || t.transactionType === 'branch_transfer';
      return !isTransfer;
    });

    // Calculate day-wise breakdown for filtered transactions (excluding transfers)
    const dayMap = new Map();
    revenueTransactions.forEach(transaction => {
      const date = new Date(transaction.transactionDate);
      const dayKey = date.toISOString().split('T')[0];
      const dayName = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

      if (!dayMap.has(dayKey)) {
        dayMap.set(dayKey, {
          date: dayKey,
          dayName,
          transactions: [],
          totalAmount: 0,
          paidAmount: 0,
          unpaidAmount: 0,
          cashAmount: 0,
          onlineAmount: 0,
        });
      }

      const dayData = dayMap.get(dayKey);
      dayData.transactions.push(transaction);
      dayData.totalAmount += transaction.totalAmount || 0;
      if (transaction.isPaid) {
        dayData.paidAmount += transaction.totalAmount || 0;
        // Tracking cash vs online for paid amounts (Handling Split Payments)
        const method = (transaction.paymentMethod || '').toLowerCase();
        if (method === 'cash') {
          dayData.cashAmount += transaction.totalAmount || 0;
        } else if (method === 'online' || method === 'gpay' || method === 'phonepe' || method === 'net banking') {
          dayData.onlineAmount += transaction.totalAmount || 0;
        } else if (method === 'split') {
          dayData.cashAmount += transaction.cashAmount || 0;
          dayData.onlineAmount += transaction.onlineAmount || 0;
        }
      } else {
        dayData.unpaidAmount += transaction.totalAmount || 0;
      }
    });

    const dayWiseData = Array.from(dayMap.values()).sort((a, b) => b.date.localeCompare(a.date));

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a5'
    });

    // Headers
    pdf.setFontSize(18);
    pdf.setTextColor(44, 62, 80);
    const headerText = selectedCollegeData ? selectedCollegeData.name.toUpperCase() : receiptSettings.receiptHeader;
    pdf.text(headerText, 74, 20, { align: 'center' }); // Fixed A5 Center

    pdf.setFontSize(12);
    pdf.setTextColor(0, 0, 0);
    pdf.setFont(undefined, 'bold');
    pdf.text(isGeneral ? 'Day-End Distribution Report' : 'Day-End Transaction Report', 74, 24, { align: 'center' });

    // Draw line under header
    pdf.setDrawColor(200, 200, 200);
    pdf.line(14, 28, 134, 28);

    let yPos = 34;

    // Report Info Section - Date Range
    if (reportFilters.startDate || reportFilters.endDate) {
      pdf.setFontSize(9);
      pdf.setFont(undefined, 'normal');
      const dateRangeText = reportFilters.startDate && reportFilters.endDate
        ? `Date Range: ${reportFilters.startDate} to ${reportFilters.endDate}`
        : reportFilters.startDate
          ? `From: ${reportFilters.startDate}`
          : `Until: ${reportFilters.endDate}`;
      pdf.text(dateRangeText, 14, yPos);
      yPos += 5;
    }

    if (!isGeneral && (reportFilters.academicYear || reportFilters.course || reportFilters.branch || reportFilters.year || reportFilters.semester || (reportFilters.selectedKits && reportFilters.selectedKits.length > 0))) {
      pdf.setFontSize(8);
      pdf.setFont(undefined, 'normal');
      const filterParts = [];
      if (reportFilters.academicYear) filterParts.push(`Academic Year: ${reportFilters.academicYear}`);
      if (reportFilters.course) filterParts.push(`Course: ${reportFilters.course.toUpperCase()}`);
      if (reportFilters.branch) filterParts.push(`Branch: ${reportFilters.branch.toUpperCase()}`);
      if (reportFilters.year) filterParts.push(`Year: ${reportFilters.year}`);
      if (reportFilters.semester) filterParts.push(`Semester: ${reportFilters.semester}`);
      if (reportFilters.selectedKits && reportFilters.selectedKits.length > 0) {
        const kitNames = reportFilters.selectedKits
          .map(id => academicKits.find(k => String(k._id) === String(id))?.name)
          .filter(Boolean);
        if (kitNames.length > 0) {
          filterParts.push(`Kits: ${kitNames.join(', ')}`);
        }
      }
      const wrappedFilterLines = pdf.splitTextToSize(filterParts.join(' | '), 120);
      pdf.text(wrappedFilterLines, 14, yPos);
      yPos += wrappedFilterLines.length * 4 + 0.5;
    }

    // Report Info Section
    const showStats =
      filteredTransactions.length > 0 &&
      (reportFilters.includeSummary || reportFilters.onlyStatistics);

    if (showStats) {
      const totalAmount = revenueTransactions.reduce((sum, t) => sum + (t.totalAmount || 0), 0);

      // Cash/Online statistics for filtered range (Handling Split Payments)
      const totalCash = revenueTransactions.filter(t => t.isPaid).reduce((sum, t) => {
        const method = (t.paymentMethod || '').toLowerCase();
        if (method === 'cash') return sum + (t.totalAmount || 0);
        if (method === 'split') return sum + (t.cashAmount || 0);
        return sum;
      }, 0);
      const totalOnline = revenueTransactions.filter(t => t.isPaid).reduce((sum, t) => {
        const method = (t.paymentMethod || '').toLowerCase();
        if (['online', 'gpay', 'phonepe', 'net banking'].includes(method)) return sum + (t.totalAmount || 0);
        if (method === 'split') return sum + (t.onlineAmount || 0);
        return sum;
      }, 0);

      // Calculate day-end sales summary if enabled
      let salesSummary = null;
      if (reportFilters.includeDayEndSales) {
        salesSummary = calculateDayEndSales(revenueTransactions);
      }

      pdf.setFontSize(10);
      pdf.setFont(undefined, 'bold');
      pdf.text(isGeneral ? 'Statistics (Filtered)' : 'Statistics (Filtered)', 14, yPos);

      const statsY = yPos + 4;
      pdf.setFont(undefined, 'normal');
      pdf.setFontSize(8);
      if (!isGeneral) {
        pdf.text(`Trx: ${revenueTransactions.length}`, 14, statsY);
        pdf.text(`Amount: ${formatCurrencyForPDF(totalAmount)}`, 35, statsY);
        pdf.text(`Cash: ${formatCurrencyForPDF(totalCash)}`, 75, statsY);
        pdf.text(`Online: ${formatCurrencyForPDF(totalOnline)}`, 110, statsY);
      } else {
        pdf.text(`Distributions: ${filteredTransactions.length}`, 14, statsY);
        // Hide financial summary for general stock distributions if needed, but keeping count is fine
      }

      yPos += 8;

      // Add Day-wise Breakdown if date range is selected
      if (dayWiseData.length > 0 && (reportFilters.startDate || reportFilters.endDate)) {
        pdf.setFontSize(9);
        pdf.setFont(undefined, 'bold');
        pdf.setTextColor(44, 62, 80);
        pdf.text(isGeneral ? 'Day-wise Distribution' : 'Day-wise Breakdown', 14, yPos);
        yPos += 5;

        const tableX = 14;
        const tableW = 120;
        const headerH = 6;
        const rowH = 5.2;

        const dayWiseCols = isGeneral
          ? [
              { label: 'Date', x: 14, w: 80, align: 'left', textX: 16 },
              { label: 'Dist', x: 94, w: 40, align: 'center', textX: 114 }
            ]
          : [
              { label: 'Date', x: 14, w: 32, align: 'left', textX: 16 },
              { label: 'Trx', x: 46, w: 16, align: 'center', textX: 54 },
              { label: 'Total', x: 62, w: 24, align: 'right', textX: 84 },
              { label: 'Cash', x: 86, w: 24, align: 'right', textX: 108 },
              { label: 'Online', x: 110, w: 24, align: 'right', textX: 132 }
            ];

        const colDividers = isGeneral ? [94] : [46, 62, 86, 110];

        const drawDayWiseHeader = (topY) => {
          pdf.setFillColor(235, 238, 242);
          pdf.setDrawColor(100, 110, 125);
          pdf.setLineWidth(0.25);
          pdf.rect(tableX, topY, tableW, headerH, 'FD');

          colDividers.forEach((divX) => {
            pdf.line(divX, topY, divX, topY + headerH);
          });

          pdf.setFont(undefined, 'bold');
          pdf.setFontSize(7.5);
          pdf.setTextColor(20, 30, 45);
          const textY = topY + 4.1;
          dayWiseCols.forEach((col) => {
            pdf.text(col.label, col.textX, textY, { align: col.align });
          });
        };

        drawDayWiseHeader(yPos);
        yPos += headerH;

        pdf.setFont(undefined, 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(30, 30, 30);

        dayWiseData.forEach((day, index) => {
          if (yPos + rowH > 185) {
            pdf.addPage();
            yPos = 14;
            drawDayWiseHeader(yPos);
            yPos += headerH;
            pdf.setFont(undefined, 'normal');
            pdf.setFontSize(7);
            pdf.setTextColor(30, 30, 30);
          }

          const rowTop = yPos;
          const textY = rowTop + 3.6;

          if (index % 2 === 1) {
            pdf.setFillColor(248, 250, 252);
            pdf.rect(tableX, rowTop, tableW, rowH, 'F');
          }

          pdf.setDrawColor(160, 170, 185);
          pdf.setLineWidth(0.2);
          pdf.rect(tableX, rowTop, tableW, rowH, 'D');

          colDividers.forEach((divX) => {
            pdf.line(divX, rowTop, divX, rowTop + rowH);
          });

          const dateStr = day.dayName.substring(0, 15);
          pdf.text(dateStr, 16, textY);
          pdf.text(`${day.transactions.length}`, isGeneral ? 114 : 54, textY, { align: 'center' });
          if (!isGeneral) {
            pdf.text(formatCurrencyForPDF(day.totalAmount), 84, textY, { align: 'right' });
            pdf.text(formatCurrencyForPDF(day.cashAmount), 108, textY, { align: 'right' });
            pdf.text(formatCurrencyForPDF(day.onlineAmount), 132, textY, { align: 'right' });
          }

          yPos += rowH;
        });

        // Summary Total Row
        if (yPos + rowH > 185) {
          pdf.addPage();
          yPos = 14;
          drawDayWiseHeader(yPos);
          yPos += headerH;
        }

        const totalRowTop = yPos;
        const totalTextY = totalRowTop + 3.6;
        pdf.setFillColor(230, 235, 245);
        pdf.setDrawColor(100, 110, 125);
        pdf.setLineWidth(0.25);
        pdf.rect(tableX, totalRowTop, tableW, rowH, 'FD');
        colDividers.forEach((divX) => {
          pdf.line(divX, totalRowTop, divX, totalRowTop + rowH);
        });

        pdf.setFont(undefined, 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text('Total', 16, totalTextY);
        const totalTrxCount = dayWiseData.reduce((sum, d) => sum + d.transactions.length, 0);
        pdf.text(`${totalTrxCount}`, isGeneral ? 114 : 54, totalTextY, { align: 'center' });
        if (!isGeneral) {
          const totalDaySum = dayWiseData.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
          const totalCashSum = dayWiseData.reduce((sum, d) => sum + (d.cashAmount || 0), 0);
          const totalOnlineSum = dayWiseData.reduce((sum, d) => sum + (d.onlineAmount || 0), 0);
          pdf.text(formatCurrencyForPDF(totalDaySum), 84, totalTextY, { align: 'right' });
          pdf.text(formatCurrencyForPDF(totalCashSum), 108, totalTextY, { align: 'right' });
          pdf.text(formatCurrencyForPDF(totalOnlineSum), 132, totalTextY, { align: 'right' });
        }

        yPos += rowH + 5;
      }

      // Add Day-End Sales Summary in statistics if enabled
      if (salesSummary && salesSummary.itemsSold.length > 0) {
        pdf.setFontSize(9);
        pdf.setFont(undefined, 'bold');
        pdf.text(isGeneral ? 'Day-End Sales Summary' : 'Day-End Sales Summary', 14, yPos);
        yPos += 5;

        pdf.setFont(undefined, 'normal');
        pdf.setFontSize(7);
        pdf.text(`Total Items Sold: ${salesSummary.statistics.totalItemsSold}`, 16, yPos);
        if (!isGeneral) {
          pdf.text(`Cash: ${formatCurrencyForPDF(salesSummary.statistics.cashAmount)}`, 50, yPos);
          pdf.text(`Online: ${formatCurrencyForPDF(salesSummary.statistics.onlineAmount)}`, 90, yPos);
        }
        yPos += 4;

        // Show top items (limit to fit on page)
        const topItems = salesSummary.itemsSold.slice(0, 10);
        pdf.setFontSize(6);
        topItems.forEach((item, idx) => {
          if (yPos > 180) {
            pdf.addPage();
            yPos = 14;
          }
          const itemName = item.name.substring(0, 30);
          pdf.text(`${idx + 1}. ${itemName}: ${item.quantity}`, 18, yPos);
          yPos += 3.5;
        });

        if (salesSummary.itemsSold.length > 10) {
          pdf.setFontSize(6);
          pdf.text(`... and ${salesSummary.itemsSold.length - 10} more items`, 18, yPos);
          yPos += 3;
        }
      }

      yPos += 8;
    }


    // Transactions Table Header
    if (!reportFilters.onlyStatistics && filteredTransactions.length > 0) {
      if (yPos > 175) {
        pdf.addPage();
        yPos = 14;
      }
      pdf.setFontSize(11);
      pdf.setFont(undefined, 'bold');
      pdf.setTextColor(44, 62, 80);
      pdf.setFillColor(240, 242, 245);
      pdf.rect(14, yPos - 4, 120, 6, 'F');
      pdf.text(isGeneral ? 'Distribution Details' : 'Transaction Details', 14, yPos);
      yPos += 6;

      const trxTableX = 14;
      const trxTableW = 120;
      const trxHeaderH = 5.5;
      const trxRowH = 5.0;

      const trxCols = isGeneral
        ? [
            { label: 'Date', x: 14, w: 26, align: 'left', textX: 16 },
            { label: 'Recipient', x: 40, w: 46, align: 'left', textX: 42 },
            { label: 'Department', x: 86, w: 48, align: 'left', textX: 88 }
          ]
        : [
            { label: 'Date', x: 14, w: 15, align: 'left', textX: 15 },
            { label: 'Student', x: 29, w: 27, align: 'left', textX: 30 },
            { label: 'Course', x: 56, w: 17, align: 'left', textX: 57 },
            { label: 'Branch', x: 73, w: 18, align: 'left', textX: 74 },
            { label: 'Year', x: 91, w: 10, align: 'center', textX: 96 },
            { label: 'Payment', x: 101, w: 15, align: 'left', textX: 102 },
            { label: 'Amount', x: 116, w: 18, align: 'right', textX: 133 }
          ];

      const trxDividers = isGeneral ? [40, 86] : [29, 56, 73, 91, 101, 116];

      const drawTrxHeader = (topY) => {
        pdf.setFillColor(235, 238, 242);
        pdf.setDrawColor(100, 110, 125);
        pdf.setLineWidth(0.25);
        pdf.rect(trxTableX, topY, trxTableW, trxHeaderH, 'FD');

        trxDividers.forEach((divX) => {
          pdf.line(divX, topY, divX, topY + trxHeaderH);
        });

        pdf.setFont(undefined, 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(20, 30, 45);
        const textY = topY + 3.8;
        trxCols.forEach((col) => {
          pdf.text(col.label, col.textX, textY, { align: col.align });
        });
      };

      drawTrxHeader(yPos);
      yPos += trxHeaderH;

      pdf.setFont(undefined, 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(30, 30, 30);

      filteredTransactions.forEach((transaction, index) => {
        if (yPos + trxRowH > 185) {
          pdf.addPage();
          yPos = 14;
          drawTrxHeader(yPos);
          yPos += trxHeaderH;
          pdf.setFont(undefined, 'normal');
          pdf.setFontSize(7);
          pdf.setTextColor(30, 30, 30);
        }

        const rowTop = yPos;
        const textY = rowTop + 3.5;

        if (index % 2 === 1) {
          pdf.setFillColor(248, 250, 252);
          pdf.rect(trxTableX, rowTop, trxTableW, trxRowH, 'F');
        }

        pdf.setDrawColor(160, 170, 185);
        pdf.setLineWidth(0.2);
        pdf.rect(trxTableX, rowTop, trxTableW, trxRowH, 'D');

        trxDividers.forEach((divX) => {
          pdf.line(divX, rowTop, divX, rowTop + trxRowH);
        });

        const date = new Date(transaction.transactionDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const studentName = (transaction.student?.name || transaction.employee?.name || 'N/A').substring(0, isGeneral ? 25 : 14);
        const course = (transaction.student?.course || transaction.employee?.department || 'N/A').toUpperCase().substring(0, isGeneral ? 15 : 8);
        const branch = (transaction.student?.branch || transaction.employee?.division || '-').toUpperCase().substring(0, 9);
        const year = transaction.student?.year ? `Y${transaction.student.year}` : '-';
        const amount = formatCurrencyForPDF(transaction.totalAmount);
        const payment = transaction.paymentMethod ? transaction.paymentMethod.toUpperCase() : 'N/A';

        pdf.text(date, isGeneral ? 16 : 15, textY);
        pdf.text(studentName, isGeneral ? 42 : 30, textY);
        pdf.text(course, isGeneral ? 88 : 57, textY);
        if (!isGeneral) {
          pdf.text(branch, 74, textY);
          pdf.text(year, 96, textY, { align: 'center' });
          pdf.text(payment, 102, textY);
          pdf.text(amount, 133, textY, { align: 'right' });
        }
        yPos += trxRowH;
      });

      yPos += 5;

      // Item Details Section (if enabled)
      if (reportFilters.includeItems) {
        pdf.setFontSize(11);
        pdf.setFont(undefined, 'bold');
        pdf.setFillColor(240, 240, 240);
        pdf.rect(14, yPos - 4, 120, 6, 'F');
        pdf.text('Item Details', 14, yPos);
        yPos += 6;

        filteredTransactions.forEach((transaction) => {
          if (transaction.items && transaction.items.length > 0) {
            // Check if we need a new page
            if (yPos > 180) {
              pdf.addPage();
              yPos = 14;
            }

            pdf.setFontSize(9);
            pdf.setFont(undefined, 'bold');
            pdf.text(`Transaction: ${transaction.transactionId || 'N/A'}`, 16, yPos);
            yPos += 4;

            // Item table header
            pdf.setFontSize(6);
            pdf.setFont(undefined, 'bold');
            pdf.setFillColor(245, 245, 245);
            pdf.rect(16, yPos - 2, 112, 4, 'F');
            pdf.text('Item Name', 18, yPos);
            pdf.text('Qty', 78, yPos);
            pdf.text('Unit Price', 92, yPos);
            pdf.text('Total', 112, yPos);
            yPos += 4;

            pdf.setFont(undefined, 'normal');
            transaction.items.forEach((item, itemIndex) => {
              if (yPos > 180) {
                pdf.addPage();
                yPos = 14;
              }

              const itemName = (item.name || 'N/A').substring(0, 25);
              const itemQty = item.quantity || 0;
              const itemPrice = formatCurrencyForPDF(item.price || 0);
              const itemTotal = formatCurrencyForPDF(item.total || 0);

              pdf.text(`${itemIndex + 1}. ${itemName}`, 18, yPos);
              pdf.text(itemQty.toString(), 78, yPos);
              pdf.text(itemPrice, 92, yPos);
              pdf.text(itemTotal, 112, yPos);
              yPos += 4;
            });

            yPos += 3;
          }
        });
      }
    } else if (!showStats) {
      pdf.setFontSize(10);
      pdf.text('No transactions found for the selected filters.', 20, yPos);
    }

    // Footer
    const pageCount = pdf.internal.pages.length - 1;
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setTextColor(150, 150, 150);
      pdf.text(`Page ${i} of ${pageCount}`, 74, 197, { align: 'center' });
      pdf.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, 74, 202, { align: 'center' });
    }

    const fileName = `Day_End_Report_${new Date().toISOString().split('T')[0]}.pdf`;
    pdf.save(fileName);
  };

  const generateStockReport = async () => {
    try {
      const isGeneral = reportFilters.stockType === 'distribute';
      const selectedCollegeId = reportFilters.collegeId || selectedCollege;

      let url;
      if (selectedCollegeId) {
        url = isGeneral
          ? apiUrl(`/api/general-products/colleges/${selectedCollegeId}/stock`)
          : apiUrl(`/api/stock-transfers/colleges/${selectedCollegeId}/stock`);
      } else {
        url = isGeneral ? apiUrl('/api/general-products') : apiUrl('/api/products');
      }

      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch products for report');

      const data = await response.json();
      let productsList = [];

      if (selectedCollegeId) {
        if (isGeneral) {
          productsList = (data.generalStock || []).map(item => ({
            ...item.product,
            stock: item.quantity
          }));
        } else {
          productsList = (data.stock || []).map(item => ({
            ...item.product,
            stock: item.quantity
          }));
        }
      } else {
        const allProducts = data;
        productsList = Array.isArray(allProducts) ? allProducts.filter(product => !product?.isSet) : [];
      }

      // Apply existing filters
      if (reportFilters.productCategory) {
        productsList = productsList.filter(p => p.category === reportFilters.productCategory);
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // Header Section
      pdf.setFontSize(18);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont(undefined, 'bold');

      const collegeData = selectedCollegeId ? colleges.find(c => c._id === selectedCollegeId) : null;
      const headerText = collegeData ? collegeData.name.toUpperCase() : receiptSettings.receiptHeader;

      pdf.text(headerText, 105, 15, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(100, 100, 100);
      pdf.setFont(undefined, 'normal');
      pdf.text(receiptSettings.receiptSubheader, 105, 20, { align: 'center' });
      
      pdf.setFontSize(14);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont(undefined, 'bold');
      const reportTitle = isGeneral ? 'General/Distribute Stock Report' : 'Academic Stock Report';
      pdf.text(reportTitle, 105, 28, { align: 'center' });

      // Draw line under header
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.5);
      pdf.line(20, 32, 190, 32);

      let yPos = 40;

      // Filter info if any
      pdf.setFontSize(9);
      pdf.setFont(undefined, 'normal');
      pdf.setTextColor(50, 50, 50);
      const filterText = [];
      if (reportFilters.productCategory) filterText.push(`Category: ${reportFilters.productCategory}`);
      if (collegeData) filterText.push(`College: ${collegeData.name}`);
      
      if (filterText.length > 0) {
        pdf.text(filterText.join(' | '), 20, yPos);
        yPos += 7;
      }

      // Summary Section
      if (reportFilters.includeSummary && productsList.length > 0) {
        const totalStock = productsList.reduce((sum, p) => sum + (p.stock || 0), 0);
        const totalValue = productsList.reduce((sum, p) => sum + ((p.stock || 0) * (p.price || 0)), 0);
        const lowStockCount = productsList.filter(p => (p.stock || 0) < 10).length;
        const outOfStockCount = productsList.filter(p => (p.stock || 0) === 0).length;

        pdf.setFontSize(9);
        pdf.setFont(undefined, 'bold');
        pdf.setFillColor(245, 245, 245);
        pdf.rect(20, yPos - 4, 170, 8, 'F');
        pdf.setTextColor(0, 0, 0);
        pdf.text('Summary:', 22, yPos + 1);

        pdf.setFont(undefined, 'normal');
        const statsText = isGeneral
          ? `Products: ${productsList.length} | Total Stock: ${totalStock} | Low Stock: ${lowStockCount} | Out of Stock: ${outOfStockCount}`
          : `Products: ${productsList.length} | Total Stock: ${totalStock} | Total Value: ${formatCurrencyForPDF(totalValue)} | Low Stock: ${lowStockCount} | Out of Stock: ${outOfStockCount}`;
        pdf.text(statsText, 45, yPos + 1);

        yPos += 12;
      }

      // Stock Details Table
      if (productsList.length > 0) {
        // Table Configuration
        const startX = 20;
        const endX = 190;
        const tableWidth = endX - startX;
        
        // Column positions and widths
        const cols = isGeneral ? {
          sno: { x: startX, w: 10, align: 'center', label: 'S.No' },
          name: { x: startX + 10, w: 95, align: 'left', label: 'Product Name' },
          stock: { x: startX + 105, w: 25, align: 'right', label: 'Stock' },
          remarks: { x: startX + 130, w: 40, align: 'left', label: 'Remarks' }
        } : {
          sno: { x: startX, w: 10, align: 'center', label: 'S.No' },
          name: { x: startX + 10, w: 65, align: 'left', label: 'Product Name' },
          price: { x: startX + 75, w: 20, align: 'right', label: 'Price' },
          stock: { x: startX + 95, w: 20, align: 'right', label: 'Stock' },
          value: { x: startX + 115, w: 25, align: 'right', label: 'Value' },
          remarks: { x: startX + 140, w: 30, align: 'left', label: 'Remarks' }
        };

        const drawTableHeader = (y) => {
          pdf.setFontSize(9);
          pdf.setFont(undefined, 'bold');
          pdf.setFillColor(230, 230, 230);
          pdf.rect(startX, y - 5, tableWidth, 7, 'F');
          pdf.setDrawColor(0, 0, 0);
          pdf.setLineWidth(0.2);
          pdf.rect(startX, y - 5, tableWidth, 7, 'D');

          // Header Text
          Object.values(cols).forEach(col => {
            let xOffset = col.x;
            if (col.align === 'center') xOffset += col.w / 2;
            if (col.align === 'right') xOffset += col.w - 2;
            if (col.align === 'left') xOffset += 2;
            pdf.text(col.label, xOffset, y, { align: col.align });
          });

          // Vertical lines for header
          let currentX = startX;
          Object.values(cols).forEach((col, idx) => {
            if (idx < Object.values(cols).length - 1) {
              currentX += col.w;
              pdf.line(currentX, y - 5, currentX, y + 2);
            }
          });
        };

        drawTableHeader(yPos);
        yPos += 7;

        pdf.setFont(undefined, 'normal');
        pdf.setFontSize(8);

        productsList.forEach((product, index) => {
          // Check for page break
          if (yPos > 275) {
            pdf.addPage();
            yPos = 20;
            drawTableHeader(yPos);
            yPos += 7;
            pdf.setFont(undefined, 'normal');
            pdf.setFontSize(8);
          }

          const rowHeight = 6;
          
          // Draw row background for alternating colors
          if (index % 2 === 1) {
            pdf.setFillColor(250, 250, 250);
            pdf.rect(startX, yPos - 4.5, tableWidth, rowHeight, 'F');
          }

          // Draw row border
          pdf.setDrawColor(200, 200, 200);
          pdf.rect(startX, yPos - 4.5, tableWidth, rowHeight, 'D');

          // Vertical lines for rows
          pdf.setDrawColor(200, 200, 200);
          let currentX = startX;
          Object.values(cols).forEach((col, idx) => {
            if (idx < Object.values(cols).length - 1) {
              currentX += col.w;
              pdf.line(currentX, yPos - 4.5, currentX, yPos - 4.5 + rowHeight);
            }
          });

          // Draw Data
          const sno = (index + 1).toString();
          const pName = (product.name || 'N/A').substring(0, isGeneral ? 60 : 40);
          const pStock = (product.stock || 0).toString();
          const pRemarks = (product.remarks || '').substring(0, isGeneral ? 25 : 18);
          
          // Helper to draw text in col
          const drawInCol = (key, text) => {
            const col = cols[key];
            let xOffset = col.x;
            if (col.align === 'center') xOffset += col.w / 2;
            if (col.align === 'right') xOffset += col.w - 2;
            if (col.align === 'left') xOffset += 2;
            pdf.text(text, xOffset, yPos, { align: col.align });
          };

          drawInCol('sno', sno);
          drawInCol('name', pName);
          
          if (isGeneral) {
            drawInCol('stock', pStock);
            drawInCol('remarks', pRemarks);
          } else {
            const pPrice = formatCurrencyForPDF(product.price || 0);
            const pValue = formatCurrencyForPDF((product.stock || 0) * (product.price || 0));
            drawInCol('price', pPrice);
            drawInCol('stock', pStock);
            drawInCol('value', pValue);
            drawInCol('remarks', pRemarks);
          }

          yPos += rowHeight;
        });
      } else {
        pdf.setFontSize(10);
        pdf.text('No products found for the selected filters.', 20, yPos);
      }

      // Footer
      const pageCount = pdf.internal.pages.length - 1;
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(150, 150, 150);
        pdf.text(`Page ${i} of ${pageCount}`, 105, 285, { align: 'center' });
        pdf.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, 105, 290, { align: 'center' });
      }

      const fileName = `Stock_Report_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);
    } catch (error) {
      console.error('Error generating stock report:', error);
      throw error;
    }
  };

  const generateVendorPurchaseReport = async () => {
    try {
      const isGeneral = reportFilters.stockType === 'distribute';
      const queryParams = new URLSearchParams();
      if (selectedCollege) queryParams.append(isGeneral ? 'college' : 'college', selectedCollege);

      const endpoint = isGeneral ? '/api/general-purchases' : '/api/stock-entries';
      // Fetch entries with college context
      const response = await fetch(apiUrl(`${endpoint}?${queryParams.toString()}`));
      if (!response.ok) throw new Error(`Failed to fetch ${isGeneral ? 'general purchases' : 'stock entries'} for report`);

      let stockEntries = await response.json();

      if (isGeneral) {
        // Normalize general purchase data to match stock entry structure for the report template
        // General purchases return a list of purchases, each with multiple items. 
        // Stock entries are usually flattened (one entry per product).
        // To keep it simple, we'll flatten the general purchases items.
        const flattenedEntries = [];
        stockEntries.forEach(purchase => {
          purchase.items.forEach(item => {
            flattenedEntries.push({
              ...purchase,
              product: item.product || { name: item.name },
              quantity: item.quantity,
              purchasePrice: item.purchasePrice,
              totalCost: item.quantity * item.purchasePrice,
              createdAt: purchase.invoiceDate || purchase.createdAt
            });
          });
        });
        stockEntries = flattenedEntries;
      }

      // Apply filters on client side
      if (reportFilters.vendor) {
        stockEntries = stockEntries.filter(entry => {
          const entryVendorId = entry.vendor?._id || entry.vendor;
          return String(entryVendorId) === String(reportFilters.vendor);
        });
      }

      if (reportFilters.productCategory) {
        stockEntries = stockEntries.filter(entry => {
          const cat = entry.product?.category || entry.category;
          return cat === reportFilters.productCategory;
        });
      }

      // Filter by date range on client side
      if (reportFilters.startDate || reportFilters.endDate) {
        stockEntries = stockEntries.filter(entry => {
          const entryDate = new Date(entry.invoiceDate || entry.createdAt);
          if (reportFilters.startDate && entryDate < new Date(reportFilters.startDate)) return false;
          if (reportFilters.endDate && entryDate > new Date(reportFilters.endDate + 'T23:59:59')) return false;
          return true;
        });
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // Header Section
      pdf.setFontSize(18);
      pdf.setTextColor(30, 58, 138);
      pdf.setFont(undefined, 'bold');
      const headerText = selectedCollegeData ? selectedCollegeData.name.toUpperCase() : receiptSettings.receiptHeader;
      pdf.text(headerText, 105, 15, { align: 'center' });
      pdf.setFontSize(12);
      pdf.setTextColor(100, 100, 100);
      pdf.setFont(undefined, 'normal');
      pdf.text(receiptSettings.receiptSubheader, 105, 22, { align: 'center' });
      pdf.setFontSize(14);
      pdf.setTextColor(30, 58, 138);
      pdf.setFont(undefined, 'bold');
      pdf.text(isGeneral ? 'Vendor General Purchase Report' : 'Vendor Purchase Report', 105, 30, { align: 'center' });

      // Draw line under header
      pdf.setDrawColor(200, 200, 200);
      pdf.line(20, 35, 190, 35);

      let yPos = 42;

      // Report Info Section
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont(undefined, 'bold');
      pdf.text('Report Information', 20, yPos);
      yPos += 6;
      pdf.setFont(undefined, 'normal');

      if (reportFilters.startDate || reportFilters.endDate) {
        pdf.text(`Date Range: ${reportFilters.startDate || 'All'} to ${reportFilters.endDate || 'All'}`, 25, yPos);
        yPos += 5;
      }
      if (reportFilters.vendor) {
        const vendorName = vendors.find(v => v._id === reportFilters.vendor)?.name || 'N/A';
        pdf.text(`Vendor: ${vendorName}`, 25, yPos);
        yPos += 5;
      }
      pdf.text(`Generated on: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`, 25, yPos);
      yPos += 8;

      // Summary Section
      if (reportFilters.includeSummary && stockEntries.length > 0) {
        const totalQuantity = stockEntries.reduce((sum, e) => sum + (e.quantity || 0), 0);
        const totalCost = stockEntries.reduce((sum, e) => sum + (e.totalCost || 0), 0);
        const uniqueVendors = new Set(stockEntries.map(e => {
          const vendorId = e.vendor?._id || e.vendor;
          return vendorId ? String(vendorId) : null;
        }).filter(Boolean)).size;

        pdf.setFontSize(11);
        pdf.setFont(undefined, 'bold');
        pdf.setFillColor(240, 240, 240);
        pdf.rect(20, yPos - 4, 170, 6, 'F');
        pdf.text('Summary Statistics', 20, yPos);
        yPos += 7;

        pdf.setFont(undefined, 'normal');
        pdf.setFontSize(9);
        pdf.text(`Total Purchase Entries: ${stockEntries.length}`, 25, yPos);
        yPos += 5;
        pdf.text(`Total Quantity Purchased: ${totalQuantity}`, 25, yPos);
        yPos += 5;
        pdf.text(`Total Purchase Cost: ${formatCurrencyForPDF(totalCost)}`, 25, yPos);
        yPos += 5;
        pdf.text(`Number of Vendors: ${uniqueVendors}`, 25, yPos);
        yPos += 8;
      }

      // Purchase Entries Table
      if (stockEntries.length > 0) {
        pdf.setFontSize(11);
        pdf.setFont(undefined, 'bold');
        pdf.setFillColor(240, 240, 240);
        pdf.rect(20, yPos - 4, 170, 6, 'F');
        pdf.text('Purchase Entries', 20, yPos);
        yPos += 7;

        // Table Headers
        pdf.setFontSize(8);
        pdf.setFont(undefined, 'bold');
        pdf.setFillColor(230, 230, 230);
        pdf.rect(20, yPos - 3, 170, 5, 'F');
        pdf.text('Date', 22, yPos);
        pdf.text('Invoice', 50, yPos);
        pdf.text('Product', 80, yPos);
        pdf.text('Vendor', 120, yPos);
        pdf.text('Qty', 150, yPos);
        pdf.text('Unit Price', 160, yPos);
        pdf.text('Total', 175, yPos);
        yPos += 6;

        pdf.setFont(undefined, 'normal');
        pdf.setFontSize(8);

        stockEntries.forEach((entry, index) => {
          // Check if we need a new page
          if (yPos > 270) {
            pdf.addPage();
            yPos = 20;
            // Redraw table headers on new page
            pdf.setFont(undefined, 'bold');
            pdf.setFontSize(8);
            pdf.setFillColor(230, 230, 230);
            pdf.rect(20, yPos - 3, 170, 5, 'F');
            pdf.text('Date', 22, yPos);
            pdf.text('Invoice', 50, yPos);
            pdf.text('Product', 80, yPos);
            pdf.text('Vendor', 120, yPos);
            pdf.text('Qty', 150, yPos);
            pdf.text('Unit Price', 160, yPos);
            pdf.text('Total', 175, yPos);
            yPos += 6;
            pdf.setFont(undefined, 'normal');
          }

          const date = new Date(entry.invoiceDate || entry.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          const invoiceNumber = (entry.invoiceNumber || 'N/A').substring(0, 12);
          const productName = (entry.product?.name || 'N/A').substring(0, 15);
          const vendorName = (entry.vendor?.name || 'N/A').substring(0, 15);
          const quantity = entry.quantity || 0;
          const purchasePrice = formatCurrencyForPDF(entry.purchasePrice || 0);
          const totalCost = formatCurrencyForPDF(entry.totalCost || 0);

          // Alternate row background
          if (index % 2 === 0) {
            pdf.setFillColor(250, 250, 250);
            pdf.rect(20, yPos - 3, 170, 5, 'F');
          }

          pdf.text(date, 22, yPos);
          pdf.text(invoiceNumber, 50, yPos);
          pdf.text(productName, 80, yPos);
          pdf.text(vendorName, 120, yPos);
          pdf.text(quantity.toString(), 150, yPos);
          pdf.text(purchasePrice, 160, yPos);
          pdf.text(totalCost, 175, yPos);
          yPos += 5;

          // Draw separator line
          if (index < stockEntries.length - 1) {
            pdf.setDrawColor(220, 220, 220);
            pdf.line(20, yPos, 190, yPos);
            yPos += 2;
          }
        });
      } else {
        pdf.setFontSize(10);
        pdf.text('No purchase entries found for the selected filters.', 20, yPos);
      }

      // Footer
      const pageCount = pdf.internal.pages.length - 1;
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(150, 150, 150);
        pdf.text(`Page ${i} of ${pageCount}`, 105, 285, { align: 'center' });
        pdf.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, 105, 290, { align: 'center' });
      }

      const fileName = `Vendor_Purchase_Report_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);
    } catch (error) {
      console.error('Error generating vendor purchase report:', error);
      throw error;
    }
  };

  const handlePrintSalesSummary = useReactToPrint({
    contentRef: salesSummaryPrintRef,
    documentTitle: `Day-End_Sales_Summary_${new Date().toISOString().split('T')[0]}`,
  });

  const generatePDF = async () => {
    if (generatingPDF) return;
    try {
      setGeneratingPDF(true);
      if (!reportType) {
        alert('Please select a report type');
        return;
      }

      if (reportType === 'day-end') {
        const isGeneral = reportFilters.stockType === 'distribute';
        // Fetch transactions based on report filters
        const queryParams = new URLSearchParams();
        queryParams.append('all', 'true');
        queryParams.append('limit', 'all');
        if (reportFilters.course && !isGeneral) queryParams.append('course', reportFilters.course);
        if (reportFilters.branch && !isGeneral) queryParams.append('branch', reportFilters.branch);
        if (reportFilters.year && !isGeneral) queryParams.append('year', reportFilters.year);
        if (reportFilters.semester && !isGeneral) queryParams.append('semester', reportFilters.semester);
        if (reportFilters.paymentMethod) queryParams.append('paymentMethod', reportFilters.paymentMethod);
        if (reportFilters.isPaid !== '') queryParams.append('isPaid', reportFilters.isPaid);
        if (reportFilters.startDate) queryParams.append('startDate', reportFilters.startDate);
        if (reportFilters.endDate) queryParams.append('endDate', reportFilters.endDate);

        const selectedCollegeId = reportFilters.collegeId || selectedCollege;
        if (selectedCollegeId) {
          queryParams.append('collegeId', selectedCollegeId);
        }

        const endpoint = isGeneral ? '/api/general-distributions' : '/api/transactions';
        const response = await fetch(apiUrl(`${endpoint}?${queryParams.toString()}`));
        if (!response.ok) throw new Error(`Failed to fetch ${isGeneral ? 'distributions' : 'transactions'} for report`);

        const rawData = await response.json();
        let reportTransactions = Array.isArray(rawData) ? rawData : (rawData.transactions || []);

        if (isGeneral) {
          // Normalize distribution data to match transaction structure for the report template
          reportTransactions = reportTransactions.map(dist => ({
            ...dist,
            transactionId: dist.distributionId,
            transactionDate: dist.distributionDate,
            student: {
              name: dist.recipientName,
              course: dist.department || '-'
            },
            transactionType: 'distribution',
            items: dist.items.map(item => ({
              ...item,
              name: item.productId?.name || item.name,
              price: item.price || 0,
              total: item.total || 0,
              category: item.productId?.category || 'General'
            }))
          }));
        } else {
          // For Academic stock transactions, items might not have category in the DB response
          // Augment with categories from the products state
          reportTransactions = reportTransactions.map(trans => ({
            ...trans,
            items: (trans.items || []).map(item => {
              if (item.category) return item;
              const prod = products.find(p => p._id === (item.product?._id || item.product));
              return { ...item, category: prod?.category || 'Academic' };
            })
          }));
        }

        // Apply product category filter if selected
        if (reportFilters.productCategory) {
          reportTransactions = reportTransactions.map(trans => {
            const filteredItems = trans.items.filter(item => item.category === reportFilters.productCategory);
            if (filteredItems.length === 0) return null;

            // Recalculate total for the transaction based on filtered items if it's a category-specific report
            const newTotal = filteredItems.reduce((sum, item) => sum + (item.total || 0), 0);
            return {
              ...trans,
              items: filteredItems,
              totalAmount: newTotal
            };
          }).filter(Boolean);
        }

        // Filter by date range on client side (keeping existing logic for safety)
        if (reportFilters.startDate || reportFilters.endDate) {
          reportTransactions = reportTransactions.filter(transaction => {
            const transDate = new Date(transaction.distributionDate || transaction.transactionDate);
            if (reportFilters.startDate) {
              const start = new Date(reportFilters.startDate.includes('T') ? reportFilters.startDate : `${reportFilters.startDate}T00:00:00`);
              if (transDate < start) return false;
            }
            if (reportFilters.endDate) {
              const end = new Date(reportFilters.endDate.includes('T') ? reportFilters.endDate : `${reportFilters.endDate}T23:59:59.999`);
              if (transDate > end) return false;
            }
            return true;
          });
        }

        if (!isGeneral) {
          if (reportFilters.branch) {
            reportTransactions = reportTransactions.filter(t => (t.student?.branch || '').trim().toLowerCase() === reportFilters.branch.trim().toLowerCase());
          }
          if (reportFilters.year) {
            reportTransactions = reportTransactions.filter(t => String(t.student?.year || '').trim() === String(reportFilters.year).trim());
          }
          if (reportFilters.semester) {
            reportTransactions = reportTransactions.filter(t => String(t.student?.semester || '').trim() === String(reportFilters.semester).trim());
          }
          const targetKitList = Array.isArray(reportFilters.selectedKits) && reportFilters.selectedKits.length > 0
            ? academicKits.filter(k => reportFilters.selectedKits.map(String).includes(String(k._id)))
            : reportFilters.academicYear
              ? academicKits.filter(k =>
                  Array.isArray(k.academicYears) &&
                  k.academicYears.some(ay => normalizeAcademicYearLabel(ay) === normalizeAcademicYearLabel(reportFilters.academicYear))
                )
              : [];

          const hasSelectedKitsFilter = Array.isArray(reportFilters.selectedKits) && reportFilters.selectedKits.length > 0;
          const selectedAcademicYearNorm = reportFilters.academicYear
            ? normalizeAcademicYearLabel(reportFilters.academicYear)
            : '';

          if (hasSelectedKitsFilter || selectedAcademicYearNorm) {
            const targetKitIdSet = new Set(targetKitList.map(k => String(k._id)));
            const allKnownKitIdSet = new Set((academicKits || []).map(k => String(k._id)));
            const targetKitNameSet = new Set(
              targetKitList
                .map(k => String(k.name || '').trim().toLowerCase())
                .filter(Boolean)
            );
            reportTransactions = reportTransactions
              .map(trans => {
                const transAy = normalizeAcademicYearLabel(
                  getDefaultAcademicYear(new Date(trans.distributionDate || trans.transactionDate || trans.createdAt || Date.now()))
                );
                const matchedItems = (trans.items || []).filter(item => {
                  const itemProdId = String(item.productId?._id || item.productId || item.product?._id || item.product || '');
                  const itemNameLower = String(item.name || '').trim().toLowerCase();

                  if (hasSelectedKitsFilter) {
                    if (itemProdId) return targetKitIdSet.has(itemProdId);
                    return Boolean(itemNameLower && targetKitNameSet.has(itemNameLower));
                  }

                  // Academic Year filter without specific kits selected:
                  // Match kits strictly by their tagged academicYears (via productId), and non-kit items by transaction date AY
                  if (itemProdId && (allKnownKitIdSet.has(itemProdId) || item.isSet)) {
                    return targetKitIdSet.has(itemProdId);
                  }
                  if (item.isSet && itemNameLower) {
                    return targetKitNameSet.has(itemNameLower);
                  }
                  return transAy === selectedAcademicYearNorm;
                });
                if (matchedItems.length === 0) return null;
                if (matchedItems.length === (trans.items || []).length) return trans;

                const newTotal = matchedItems.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
                const updated = {
                  ...trans,
                  items: matchedItems,
                  totalAmount: newTotal,
                };
                if ((trans.paymentMethod || '').toLowerCase() === 'split' && (trans.totalAmount || 0) > 0) {
                  const ratio = newTotal / trans.totalAmount;
                  updated.cashAmount = Math.round((trans.cashAmount || 0) * ratio * 100) / 100;
                  updated.onlineAmount = Math.round((newTotal - updated.cashAmount) * 100) / 100;
                }
                return updated;
              })
              .filter(Boolean);
          }
        }

        // Check if only day-end sales summary is selected (without PDF generation)
        // Show print option if only day-end sales is selected and other options are disabled
        if (reportFilters.includeDayEndSales &&
          !reportFilters.includeSummary &&
          !reportFilters.includeItems) {
          // Show print option instead of PDF
          const salesData = calculateDayEndSales(reportTransactions);
          setSalesSummaryData({
            ...salesData,
            dateRange: {
              start: reportFilters.startDate,
              end: reportFilters.endDate,
            },
            filters: {
              academicYear: reportFilters.academicYear,
              course: reportFilters.course,
              semester: reportFilters.semester,
              selectedKits: reportFilters.selectedKits,
              paymentMethod: reportFilters.paymentMethod,
              isPaid: reportFilters.isPaid,
            }
          });
          setShowSalesSummaryPrint(true);
          setShowReportModal(false);
          setReportType('');
          return;
        }

        await generateDayEndReport(reportTransactions, selectedCollegeId);
      } else if (reportType === 'stock') {
        await generateStockReport();
      } else if (reportType === 'vendor-purchase') {
        await generateVendorPurchaseReport();
      }

      setShowReportModal(false);
      setReportType('');
      alert('PDF report generated successfully!');
    } catch (error) {
      console.error('Error generating PDF report:', error);
      alert('Error generating report: ' + error.message);
    } finally {
      setGeneratingPDF(false);
    }
  };

  const showReportModal = isOpen;
  const setShowReportModal = (val) => {
    if (!val) onClose();
  };

  return (
    <>
      {/* Reports Modal */}
      {
        showReportModal && (
          <div className="fixed inset-0 flex items-center justify-center z-50 p-4" style={{ backgroundColor: 'rgba(0, 0, 0, 0.1)' }} onClick={() => {
            setShowReportModal(false);
            setReportType('');
          }}>
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="p-6 border-b border-gray-200 flex items-center justify-between sticky top-0 bg-white">
                <h2 className="text-2xl font-bold text-gray-900">Generate Report</h2>
                <button
                  onClick={() => {
                    setShowReportModal(false);
                    setReportType('');
                  }}
                  className="w-8 h-8 bg-gray-100 hover:bg-gray-200 rounded-full flex items-center justify-center transition-colors"
                >
                  <X size={18} className="text-gray-600" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {!reportType ? (
                  // Report Type Selection
                  <div className="space-y-4">
                    <p className="text-sm text-gray-600 mb-4">Select the type of report you want to generate</p>
                    <div className="grid grid-cols-1 gap-4">
                      <button
                        onClick={() => {
                          setReportType('day-end');
                          // Reset to today's date when selecting day-end report
                          setReportFilters(prev => ({
                            ...prev,
                            startDate: getTodayDate(),
                            endDate: getTodayDate(),
                            academicYear: '',
                            branch: '',
                            year: '',
                            semester: '',
                            selectedKits: [],
                          }));
                        }}
                        className="p-6 border-2 border-gray-200 rounded-xl hover:border-purple-500 hover:bg-purple-50 transition-all text-left"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                            <Receipt className="text-purple-600" size={24} />
                          </div>
                          <div>
                            <h3 className="font-semibold text-gray-900">Day-End Report</h3>
                            <p className="text-sm text-gray-600">Transaction report with date filters</p>
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => setReportType('stock')}
                        className="p-6 border-2 border-gray-200 rounded-xl hover:border-blue-500 hover:bg-blue-50 transition-all text-left"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                            <Package className="text-blue-600" size={24} />
                          </div>
                          <div>
                            <h3 className="font-semibold text-gray-900">Stock Report</h3>
                            <p className="text-sm text-gray-600">Current stock levels for all products</p>
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => setReportType('vendor-purchase')}
                        className="p-6 border-2 border-gray-200 rounded-xl hover:border-green-500 hover:bg-green-50 transition-all text-left"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                            <Building2 className="text-green-600" size={24} />
                          </div>
                          <div>
                            <h3 className="font-semibold text-gray-900">Vendor Purchase Report</h3>
                            <p className="text-sm text-gray-600">Purchase entries from vendors</p>
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                ) : (
                  // Report Filters based on type
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 mb-4">
                      <button
                        onClick={() => setReportType('')}
                        className="text-gray-500 hover:text-gray-700"
                      >
                        ← Back
                      </button>
                      <span className="text-gray-400">|</span>
                      <span className="text-sm font-medium text-gray-700">
                        {reportType === 'day-end' && 'Day-End Report'}
                        {reportType === 'stock' && 'Stock Report'}
                        {reportType === 'vendor-purchase' && 'Vendor Purchase Report'}
                      </span>
                    </div>

                    {/* Shared College Selector (SuperAdmin only) */}
                    {isSuperAdmin && (
                      <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-2">College / Campus</label>
                        <div className="relative">
                          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                          <select
                            value={reportFilters.collegeId}
                            onChange={(e) => setReportFilters({ ...reportFilters, collegeId: e.target.value })}
                            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none"
                          >
                            <option value="">Central Warehouse (Global)</option>
                            {colleges.map(college => (
                              <option key={college._id} value={college._id}>
                                {college.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Day-End Report Filters */}
                    {reportType === 'day-end' && (
                      <>
                        <div className="mb-4">
                          <label className="block text-sm font-medium text-gray-700 mb-2">Stock Type</label>
                          <div className="flex gap-4">
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="academic"
                                checked={reportFilters.stockType === 'academic'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              Academic Stock
                            </label>
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="distribute"
                                checked={reportFilters.stockType === 'distribute'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              General/Distribute Stock
                            </label>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
                            <div className="relative">
                              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                              <input
                                type="date"
                                value={reportFilters.startDate}
                                onChange={(e) => setReportFilters({ ...reportFilters, startDate: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
                            <div className="relative">
                              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                              <input
                                type="date"
                                value={reportFilters.endDate}
                                onChange={(e) => setReportFilters({ ...reportFilters, endDate: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                            </div>
                          </div>
                        </div>
                        {reportFilters.stockType === 'academic' && (
                          <>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">Academic Year</label>
                              <select
                                value={reportFilters.academicYear}
                                onChange={(e) => setReportFilters({ ...reportFilters, academicYear: e.target.value, selectedKits: [] })}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              >
                                <option value="">All Academic Years</option>
                                {reportAcademicYearOptions.map(ay => (
                                  <option key={ay} value={ay}>
                                    {ay}{ay === currentAcademicYear ? ' (Current)' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Course</label>
                                <select
                                  value={reportFilters.course}
                                  onChange={(e) => setReportFilters({ ...reportFilters, course: e.target.value, branch: '', year: '', semester: '', selectedKits: [] })}
                                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                >
                                  <option value="">All Courses</option>
                                  {courseOptions.map(course => (
                                    <option key={course} value={course}>{course.toUpperCase()}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Branch</label>
                                <select
                                  value={reportFilters.branch}
                                  onChange={(e) => setReportFilters({ ...reportFilters, branch: e.target.value })}
                                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                >
                                  <option value="">All Branches</option>
                                  {reportBranchOptions.map(branch => (
                                    <option key={branch} value={branch}>{branch.toUpperCase()}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Year</label>
                                <select
                                  value={reportFilters.year}
                                  onChange={(e) => setReportFilters({ ...reportFilters, year: e.target.value })}
                                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                >
                                  <option value="">All Years</option>
                                  {reportYearOptions.map(year => (
                                    <option key={year} value={String(year)}>Year {year}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Semester</label>
                                <select
                                  value={reportFilters.semester}
                                  onChange={(e) => setReportFilters({ ...reportFilters, semester: e.target.value })}
                                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                >
                                  <option value="">All Semesters</option>
                                  {reportSemesterOptions.map(sem => (
                                    <option key={sem} value={String(sem)}>Semester {sem}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">Payment Method</label>
                              <select
                                value={reportFilters.paymentMethod}
                                onChange={(e) => setReportFilters({ ...reportFilters, paymentMethod: e.target.value })}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              >
                                <option value="">All Payment Methods</option>
                                <option value="cash">Cash</option>
                                <option value="online">Online</option>
                              </select>
                            </div>
                          </>
                        )}
                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
                            <select
                              value={reportFilters.productCategory}
                              onChange={(e) => setReportFilters({ ...reportFilters, productCategory: e.target.value })}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            >
                              <option value="">All Categories</option>
                              {availableCategories.map(category => (
                                <option key={category} value={category}>{category}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Payment Status</label>
                            <select
                              value={reportFilters.isPaid}
                              onChange={(e) => setReportFilters({ ...reportFilters, isPaid: e.target.value })}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            >
                              <option value="">All Payment Status</option>
                              <option value="true">Paid</option>
                              <option value="false">Unpaid</option>
                            </select>
                          </div>
                        )}
                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <label className="block text-sm font-medium text-gray-700">Kits / Sets Selection</label>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => setReportFilters({ ...reportFilters, selectedKits: reportKitOptions.map(k => String(k._id)) })}
                                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                                >
                                  Select All
                                </button>
                                <span className="text-gray-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setReportFilters({ ...reportFilters, selectedKits: [] })}
                                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                                >
                                  Clear All
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 border border-gray-200 rounded-lg max-h-44 overflow-y-auto bg-gray-50">
                              {reportKitOptions.length === 0 ? (
                                <p className="text-sm text-gray-500 col-span-2 text-center py-3">No kits available for these filters</p>
                              ) : (
                                reportKitOptions.map(kit => (
                                  <label key={kit._id} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                                    <input
                                      type="checkbox"
                                      checked={reportFilters.selectedKits.includes(String(kit._id))}
                                      onChange={(e) => {
                                        const kitId = String(kit._id);
                                        const nextSelected = e.target.checked
                                          ? [...reportFilters.selectedKits, kitId]
                                          : reportFilters.selectedKits.filter(id => id !== kitId);
                                        setReportFilters({ ...reportFilters, selectedKits: nextSelected });
                                      }}
                                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 shrink-0"
                                    />
                                    <span className="truncate">{kit.name}</span>
                                  </label>
                                ))
                              )}
                            </div>
                            {reportFilters.selectedKits.length > 0 && (
                              <p className="text-xs text-blue-600 mt-1.5 font-medium">
                                {reportFilters.selectedKits.length} kit(s) selected
                              </p>
                            )}
                          </div>
                        )}
                        <div className="pt-4 border-t border-gray-200 space-y-3">
                          <h3 className="text-sm font-semibold text-gray-700 mb-3">Report Options</h3>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="includeItems"
                              checked={reportFilters.includeItems}
                              onChange={(e) => setReportFilters({ ...reportFilters, includeItems: e.target.checked })}
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label htmlFor="includeItems" className="text-sm font-medium text-gray-700 cursor-pointer">
                              Include item details in report
                            </label>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="includeSummary"
                              checked={reportFilters.includeSummary}
                              onChange={(e) => setReportFilters({
                                ...reportFilters,
                                includeSummary: e.target.checked,
                                onlyStatistics: e.target.checked ? false : reportFilters.onlyStatistics
                              })}
                              disabled={reportFilters.onlyStatistics}
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                            />
                            <label htmlFor="includeSummary" className={`text-sm font-medium cursor-pointer ${reportFilters.onlyStatistics ? 'text-gray-400' : 'text-gray-700'}`}>
                              Include summary statistics (with transaction details table)
                            </label>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="onlyStatistics"
                              checked={reportFilters.onlyStatistics}
                              onChange={(e) =>
                                setReportFilters({
                                  ...reportFilters,
                                  onlyStatistics: e.target.checked,
                                  includeSummary: e.target.checked ? true : reportFilters.includeSummary,
                                  includeItems: e.target.checked ? false : reportFilters.includeItems,
                                })
                              }
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label htmlFor="onlyStatistics" className="text-sm font-medium text-gray-700 cursor-pointer">
                              Statistics only mode (no transaction details table)
                            </label>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="includeDayEndSales"
                              checked={reportFilters.includeDayEndSales}
                              onChange={(e) => setReportFilters({ ...reportFilters, includeDayEndSales: e.target.checked })}
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label htmlFor="includeDayEndSales" className="text-sm font-medium text-gray-700 cursor-pointer">
                              Include day-end sales summary (items sold with quantities)
                            </label>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Stock Report Filters */}
                    {reportType === 'stock' && (
                      <>
                        <div className="mb-4">
                          <label className="block text-sm font-medium text-gray-700 mb-2">Stock Type</label>
                          <div className="flex gap-4">
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="academic"
                                checked={reportFilters.stockType === 'academic'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              Academic Stock
                            </label>
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="distribute"
                                checked={reportFilters.stockType === 'distribute'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              Distribute Stock
                            </label>
                          </div>
                        </div>

                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Course</label>
                            <select
                              value={reportFilters.course}
                              onChange={(e) => setReportFilters({ ...reportFilters, course: e.target.value })}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            >
                              <option value="">All Courses</option>
                              {courseOptions.map(course => (
                                <option key={course} value={course}>{course.toUpperCase()}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Product Category</label>
                            <select
                              value={reportFilters.productCategory}
                              onChange={(e) => setReportFilters({ ...reportFilters, productCategory: e.target.value })}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            >
                              <option value="">All Categories</option>
                              {availableCategories.map(category => (
                                <option key={category} value={category}>{category}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className="pt-4 border-t border-gray-200 space-y-3">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="includeSummaryStock"
                              checked={reportFilters.includeSummary}
                              onChange={(e) => setReportFilters({ ...reportFilters, includeSummary: e.target.checked })}
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label htmlFor="includeSummaryStock" className="text-sm font-medium text-gray-700 cursor-pointer">
                              Include summary statistics
                            </label>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Vendor Purchase Report Filters */}
                    {reportType === 'vendor-purchase' && (
                      <>
                        <div className="mb-4">
                          <label className="block text-sm font-medium text-gray-700 mb-2">Stock Type</label>
                          <div className="flex gap-4">
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="academic"
                                checked={reportFilters.stockType === 'academic'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              Academic Stock
                            </label>
                            <label className="flex items-center cursor-pointer">
                              <input
                                type="radio"
                                value="distribute"
                                checked={reportFilters.stockType === 'distribute'}
                                onChange={(e) => setReportFilters({ ...reportFilters, stockType: e.target.value })}
                                className="mr-2 text-blue-600 focus:ring-blue-500"
                              />
                              General/Distribute Stock
                            </label>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
                            <div className="relative">
                              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                              <input
                                type="date"
                                value={reportFilters.startDate}
                                onChange={(e) => setReportFilters({ ...reportFilters, startDate: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
                            <div className="relative">
                              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                              <input
                                type="date"
                                value={reportFilters.endDate}
                                onChange={(e) => setReportFilters({ ...reportFilters, endDate: e.target.value })}
                                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              />
                            </div>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Vendor</label>
                          <select
                            value={reportFilters.vendor}
                            onChange={(e) => setReportFilters({ ...reportFilters, vendor: e.target.value })}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          >
                            <option value="">All Vendors</option>
                            {vendors.map(vendor => (
                              <option key={vendor._id} value={vendor._id}>{vendor.name}</option>
                            ))}
                          </select>
                        </div>
                        {reportFilters.stockType === 'academic' && (
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
                            <select
                              value={reportFilters.productCategory}
                              onChange={(e) => setReportFilters({ ...reportFilters, productCategory: e.target.value })}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            >
                              <option value="">All Categories</option>
                              {availableCategories.map(category => (
                                <option key={category} value={category}>{category}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className="pt-4 border-t border-gray-200 space-y-3">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="includeSummaryVendor"
                              checked={reportFilters.includeSummary}
                              onChange={(e) => setReportFilters({ ...reportFilters, includeSummary: e.target.checked })}
                              className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label htmlFor="includeSummaryVendor" className="text-sm font-medium text-gray-700 cursor-pointer">
                              Include summary statistics
                            </label>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Actions */}
                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                      <button
                        onClick={() => {
                          setShowReportModal(false);
                          setReportType('');
                        }}
                        className="px-6 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={generatePDF}
                        disabled={generatingPDF}
                        className={`px-6 py-2 bg-gradient-to-r from-purple-600 to-purple-700 text-white rounded-lg hover:from-purple-700 hover:to-purple-800 transition-all font-medium flex items-center gap-2 ${generatingPDF ? 'opacity-70 cursor-not-allowed' : ''}`}
                      >
                        {generatingPDF ? (
                          <Loader2 size={18} className="animate-spin" />
                        ) : (
                          <Download size={18} />
                        )}
                        {generatingPDF ? 'Generating...' : 'Generate PDF'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      }

      {/* Day-End Sales Summary Print Modal */}
      {
        showSalesSummaryPrint && salesSummaryData && (
          <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowSalesSummaryPrint(false)}>
            <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="p-6 border-b border-gray-200 flex items-center justify-between sticky top-0 bg-white">
                <h2 className="text-2xl font-bold text-gray-900">Day-End Sales Summary</h2>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handlePrintSalesSummary}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                  >
                    <Printer size={18} />
                    Print
                  </button>
                  <button
                    onClick={() => setShowSalesSummaryPrint(false)}
                    className="w-8 h-8 bg-gray-100 hover:bg-gray-200 rounded-full flex items-center justify-center transition-colors"
                  >
                    <X size={18} className="text-gray-600" />
                  </button>
                </div>
              </div>
              <div className="p-6">
                {/* Preview */}
                <div className="mb-6 p-4 bg-gray-50 rounded-lg">
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Preview</h3>
                  <div className="text-xs text-gray-600 space-y-1">
                    <p>Date Range: {salesSummaryData.dateRange.start} to {salesSummaryData.dateRange.end}</p>
                    {salesSummaryData.filters.course && <p>Course: {salesSummaryData.filters.course.toUpperCase()}</p>}
                    <p>Total Transactions: {salesSummaryData.statistics.totalTransactions}</p>
                    <p>Total Items Sold: {salesSummaryData.statistics.totalItemsSold}</p>
                    <p>Cash Amount: {formatCurrency(salesSummaryData.statistics.cashAmount)}</p>
                    <p>Online Amount: {formatCurrency(salesSummaryData.statistics.onlineAmount)}</p>
                    <p>Total Amount: {formatCurrency(salesSummaryData.statistics.totalAmount)}</p>
                  </div>
                </div>

                {/* Thermal Printable Content */}
                <div ref={salesSummaryPrintRef} className="hidden print:block thermal-receipt" data-thermal-print="true">
                  <style>{`
                  /* Thermal Printer Optimized - 80mm paper */
                  @page {
                    size: 80mm auto;
                    margin: 2mm 3mm;
                  }
                  @media print {
                    *, *::before, *::after {
                      box-shadow: none !important;
                      text-shadow: none !important;
                    }
                    html, body {
                      width: 80mm !important;
                      max-width: 80mm !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      font-family: 'Arial Black', 'Helvetica Bold', 'Arial', sans-serif !important;
                      font-size: 11px !important;
                      font-weight: 700 !important;
                      line-height: 1.4 !important;
                      color: #000 !important;
                      background: #fff !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                      -webkit-font-smoothing: none !important;
                    }
                    .thermal-receipt {
                      width: 100% !important;
                      max-width: 74mm !important;
                      margin: 0 auto !important;
                      padding: 2mm !important;
                      font-weight: 700 !important;
                    }
                    .thermal-header {
                      text-align: center !important;
                      border-bottom: 2px solid #000 !important;
                      padding-bottom: 2mm !important;
                      margin-bottom: 2mm !important;
                    }
                    .thermal-header h1 {
                      font-size: 13px !important;
                      font-weight: 900 !important;
                      margin: 0 0 1mm 0 !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.5px !important;
                    }
                    .thermal-header p {
                      font-size: 10px !important;
                      font-weight: 700 !important;
                      margin: 0 !important;
                    }
                    .thermal-info {
                      border-bottom: 2px solid #000 !important;
                      padding-bottom: 2mm !important;
                      margin-bottom: 2mm !important;
                    }
                    .thermal-info p {
                      font-size: 10px !important;
                      font-weight: 700 !important;
                      margin: 1mm 0 !important;
                      display: flex !important;
                      justify-content: space-between !important;
                    }
                    .thermal-table {
                      width: 100% !important;
                      border-collapse: collapse !important;
                      font-size: 10px !important;
                      font-weight: 700 !important;
                      margin: 2mm 0 !important;
                    }
                    .thermal-table th,
                    .thermal-table td {
                      padding: 1.5mm 0.5mm !important;
                      text-align: left !important;
                      border: none !important;
                      vertical-align: top !important;
                      font-weight: 700 !important;
                    }
                    .thermal-table th {
                      border-bottom: 2px solid #000 !important;
                      font-weight: 900 !important;
                      font-size: 10px !important;
                    }
                    .thermal-table tbody tr {
                      border-bottom: none !important;
                    }
                    .thermal-table th:last-child,
                    .thermal-table td:last-child {
                      text-align: right !important;
                    }
                    .thermal-total {
                      border-top: 2px solid #000 !important;
                      padding-top: 2mm !important;
                      margin-top: 2mm !important;
                      display: flex !important;
                      justify-content: space-between !important;
                      font-weight: 900 !important;
                      font-size: 12px !important;
                    }
                    .thermal-footer {
                      text-align: center !important;
                      margin-top: 3mm !important;
                      padding-top: 2mm !important;
                      border-top: 2px solid #000 !important;
                      font-size: 9px !important;
                      font-weight: 700 !important;
                    }
                    .no-print {
                      display: none !important;
                    }
                  }
                `}</style>

                  {/* Thermal Header */}
                  <div className="thermal-header">
                    <h1>{receiptSettings.receiptHeader}</h1>
                    <p style={{ textAlign: 'center', fontSize: '10px', marginTop: '1mm' }}>
                      Day-End Sales Summary | {new Date(salesSummaryData.dateRange.start).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric'
                      })}
                      {salesSummaryData.dateRange.start !== salesSummaryData.dateRange.end &&
                        ` - ${new Date(salesSummaryData.dateRange.end).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric'
                        })}`
                      }
                    </p>
                  </div>

                  {/* Statistics Info */}
                  <div className="thermal-info">
                    <p>
                      <span>Transactions: {salesSummaryData.statistics.totalTransactions}</span>
                      <span>Amount: ₹{Number(salesSummaryData.statistics.totalAmount).toFixed(2)}</span>
                    </p>
                    <p>
                      <span>Cash: ₹{Number(salesSummaryData.statistics.cashAmount).toFixed(2)}</span>
                      <span>Online: ₹{Number(salesSummaryData.statistics.onlineAmount).toFixed(2)}</span>
                    </p>
                    {salesSummaryData.filters.course && (
                      <p><span>Course:</span> <span>{salesSummaryData.filters.course.toUpperCase()}</span></p>
                    )}
                  </div>

                  {/* Items Sold Table */}
                  <table className="thermal-table">
                    <thead>
                      <tr>
                        <th style={{ width: '85%' }}>Item Name</th>
                        <th style={{ width: '15%', textAlign: 'right' }}>Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesSummaryData.itemsSold.map((item, idx) => (
                        <tr key={idx}>
                          <td>{item.name}</td>
                          <td style={{ textAlign: 'right' }}>{item.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Total Items Sold */}
                  <div className="thermal-total">
                    <span>TOTAL ITEMS SOLD:</span>
                    <span>{salesSummaryData.statistics.totalItemsSold}</span>
                  </div>

                  {/* Footer */}
                  <div className="thermal-footer">
                    <p>Generated on {new Date().toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}</p>
                    <p>Thank you! 💖 PydahSoft 💖</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
    </>
  );
};

export default GenerateReportModal;
