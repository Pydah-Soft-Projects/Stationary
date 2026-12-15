import ExcelJS from 'exceljs';

const COLORS = {
  headerFill: 'FFF9FAFB',
  headerFont: 'FF374151',
  incomeFill: 'FFECFDF5',
  incomeFont: 'FF047857',
  incomeTotalFill: 'FFD1FAE5',
  transferFill: 'FFFFFBEB',
  transferFont: 'FFB45309',
  transferTotalFill: 'FFFEF3C7',
  evenRowFill: 'FFFFFFFF',
  oddRowFill: 'FFF9FAFB',
  totalRowFill: 'FFF3F4F6',
  totalColFill: 'FFF3F4F6',
  grandTotalColFill: 'FFDBEAFE',
  border: 'FFE5E7EB',
  mutedFont: 'FF9CA3AF',
  bodyFont: 'FF111827',
};

const applyBorder = (cell) => {
  cell.border = {
    top: { style: 'thin', color: { argb: COLORS.border } },
    left: { style: 'thin', color: { argb: COLORS.border } },
    bottom: { style: 'thin', color: { argb: COLORS.border } },
    right: { style: 'thin', color: { argb: COLORS.border } },
  };
};

const styleHeaderRow = (row, totalCols) => {
  row.height = 22;
  for (let col = 1; col <= totalCols; col += 1) {
    const cell = row.getCell(col);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerFill } };
    cell.font = { bold: true, size: 10, color: { argb: COLORS.headerFont } };
    cell.alignment = { vertical: 'middle', horizontal: col <= 2 ? 'left' : 'right' };
    applyBorder(cell);
  }
};

const styleSummaryLabelCell = (cell, fill, fontColor, bold = true) => {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  cell.font = { bold, size: 11, color: { argb: fontColor } };
  cell.alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(cell);
};

const styleCurrencyCell = (cell, fill, fontColor, bold = true) => {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  cell.font = { bold, size: 11, color: { argb: fontColor } };
  cell.alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(cell);
};

const styleQtyCell = (cell, fill, qty, bold = false) => {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  cell.font = {
    bold,
    size: 11,
    color: { argb: qty > 0 ? COLORS.bodyFont : COLORS.mutedFont },
  };
  cell.alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(cell);
};

const styleQtyCellWithBreakdown = (cell, fill, qty, cashQty = 0, onlineQty = 0, bold = false, withCounts = true) => {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  cell.font = {
    bold,
    size: qty > 0 && withCounts && (cashQty > 0 || onlineQty > 0) ? 9 : 11,
    color: { argb: qty > 0 ? COLORS.bodyFont : COLORS.mutedFont },
  };
  applyBorder(cell);

  if (withCounts && qty > 0 && (cashQty > 0 || onlineQty > 0)) {
    let text = `${qty}`;
    const parts = [];
    if (cashQty > 0) parts.push(`C:${cashQty}`);
    if (onlineQty > 0) parts.push(`O:${onlineQty}`);
    text += `\n(${parts.join(', ')})`;
    cell.value = text;
    cell.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };
  } else {
    cell.value = qty > 0 ? qty : '-';
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
  }
};

const downloadWorkbook = async (workbook, filename) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const sanitizeFilename = (name) =>
  (name || 'Report').replace(/[<>:"/\\|?*]/g, '_').replace(/\s+/g, '_');

export const exportMonthlySaleReportExcel = async ({
  report,
  formatCurrency,
  getProductPrice,
  warehouseName = '',
}) => {
  if (!report || report.items.length === 0) return;

  const { months, items, itemMonthlySales, monthlyRevenue, monthlyTransferRevenue, monthlyTotals } = report;
  const totalCols = 2 + months.length + 1;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Monthly Sale Report');

  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 42;
  months.forEach((_, index) => {
    sheet.getColumn(3 + index).width = 14;
  });
  sheet.getColumn(totalCols).width = 16;

  let rowNum = 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const titleCell = sheet.getCell(rowNum, 1);
  titleCell.value = warehouseName
    ? `Monthly Sale Report - ${warehouseName}`
    : 'Monthly Sale Report';
  titleCell.font = { bold: true, size: 14, color: { argb: COLORS.bodyFont } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  rowNum += 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const subtitleCell = sheet.getCell(rowNum, 1);
  subtitleCell.value = 'Comprehensive view of all items sold across all months';
  subtitleCell.font = { size: 10, color: { argb: 'FF6B7280' } };
  rowNum += 2;

  const headerRow = sheet.getRow(rowNum);
  headerRow.values = ['S.No', 'Item Name', ...months.map((m) => m.name.toUpperCase()), 'TOTAL'];
  styleHeaderRow(headerRow, totalCols);
  const headerRowNum = rowNum;
  rowNum += 1;

  const incomeRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 2);
  incomeRow.getCell(1).value = 'MONTHLY INCOME';
  styleSummaryLabelCell(incomeRow.getCell(1), COLORS.incomeFill, COLORS.incomeFont);
  months.forEach((month, index) => {
    const revenue = monthlyRevenue.get(month.key) || 0;
    const cell = incomeRow.getCell(3 + index);
    cell.value = revenue > 0 ? formatCurrency(revenue) : '-';
    styleCurrencyCell(cell, COLORS.incomeFill, COLORS.incomeFont);
  });
  const incomeTotal = Array.from(monthlyRevenue.values()).reduce((sum, rev) => sum + rev, 0);
  const incomeTotalCell = incomeRow.getCell(totalCols);
  incomeTotalCell.value = formatCurrency(incomeTotal);
  styleCurrencyCell(incomeTotalCell, COLORS.incomeTotalFill, COLORS.incomeFont);
  rowNum += 1;

  const transferRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 2);
  transferRow.getCell(1).value = 'COLLEGE TRANSFERS';
  styleSummaryLabelCell(transferRow.getCell(1), COLORS.transferFill, COLORS.transferFont);
  months.forEach((month, index) => {
    const transferRev = monthlyTransferRevenue.get(month.key) || 0;
    const cell = transferRow.getCell(3 + index);
    cell.value = transferRev > 0 ? formatCurrency(transferRev) : '-';
    styleCurrencyCell(cell, COLORS.transferFill, COLORS.transferFont);
  });
  const transferTotal = Array.from(monthlyTransferRevenue.values()).reduce((sum, rev) => sum + rev, 0);
  const transferTotalCell = transferRow.getCell(totalCols);
  transferTotalCell.value = formatCurrency(transferTotal);
  styleCurrencyCell(transferTotalCell, COLORS.transferTotalFill, COLORS.transferFont);
  rowNum += 1;

  items.forEach((itemName, itemIndex) => {
    const itemSales = itemMonthlySales.get(itemName) || new Map();
    const currentPrice = getProductPrice(itemName);
    const rowTotal = Array.from(itemSales.values()).reduce((sum, qty) => sum + qty, 0);
    const itemRow = sheet.getRow(rowNum);
    const itemLabel =
      currentPrice > 0 ? `${itemName} (${formatCurrency(currentPrice)})` : itemName;
    const rowFill = itemIndex % 2 === 0 ? COLORS.evenRowFill : COLORS.oddRowFill;

    itemRow.getCell(1).value = itemIndex + 1;
    itemRow.getCell(2).value = itemLabel;
    itemRow.height = 20;
    itemRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    itemRow.getCell(1).font = { size: 11, color: { argb: COLORS.bodyFont } };
    itemRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    applyBorder(itemRow.getCell(1));
    itemRow.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    itemRow.getCell(2).font = { size: 11, color: { argb: COLORS.bodyFont } };
    itemRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
    applyBorder(itemRow.getCell(2));

    months.forEach((month, index) => {
      const qty = itemSales.get(month.key) || 0;
      const cell = itemRow.getCell(3 + index);
      cell.value = qty > 0 ? qty : '-';
      styleQtyCell(cell, rowFill, qty);
    });
    const totalCell = itemRow.getCell(totalCols);
    totalCell.value = rowTotal > 0 ? rowTotal : '-';
    styleQtyCell(totalCell, COLORS.totalColFill, rowTotal, true);
    rowNum += 1;
  });

  const grandTotalRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 2);
  grandTotalRow.getCell(1).value = 'GRAND TOTAL';
  styleSummaryLabelCell(grandTotalRow.getCell(1), COLORS.totalRowFill, COLORS.bodyFont);
  months.forEach((month, index) => {
    const monthTotal = monthlyTotals.get(month.key) || 0;
    const cell = grandTotalRow.getCell(3 + index);
    cell.value = monthTotal > 0 ? monthTotal : '-';
    styleQtyCell(cell, COLORS.totalRowFill, monthTotal, true);
  });
  const grandTotal = Array.from(monthlyTotals.values()).reduce((sum, total) => sum + total, 0);
  const grandTotalCell = grandTotalRow.getCell(totalCols);
  grandTotalCell.value = grandTotal;
  styleQtyCell(grandTotalCell, COLORS.grandTotalColFill, grandTotal, true);

  sheet.views = [{ state: 'frozen', ySplit: headerRowNum, activeCell: 'A1' }];

  const dateStamp = new Date().toISOString().split('T')[0];
  const warehousePart = warehouseName ? `_${sanitizeFilename(warehouseName)}` : '';
  await downloadWorkbook(workbook, `Monthly_Sale_Report${warehousePart}_${dateStamp}.xlsx`);
};

export const exportDailyBreakdownReportExcel = async ({
  report,
  formatCurrency,
  getProductPrice,
  getProductGroup = () => '',
  warehouseName = '',
  paymentFilter = 'all',
  withCounts = true, // Default to true for backward compatibility
}) => {
  const {
    days,
    items,
    itemDailySales,
    itemDailySalesCash,
    itemDailySalesOnline,
    dailyTotals,
    dailyTotalsCash,
    dailyTotalsOnline,
    dailyRevenue,
    dailyTransferRevenue,
    monthName,
    dateRangeText,
  } = report;

  // Sort items by Group first (ungrouped last), then by Item Name
  const sortedByGroupItems = [...items].sort((a, b) => {
    const gA = (getProductGroup(a) || '').trim();
    const gB = (getProductGroup(b) || '').trim();
    if (!gA && gB) return 1;
    if (gA && !gB) return -1;
    const gCmp = gA.localeCompare(gB, undefined, { sensitivity: 'base' });
    if (gCmp !== 0) return gCmp;
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  });

  // Columns: S.No (1), Item Name (2), Price (3), Group (4), Days (5..4+days.length), TOTAL, TOTAL AMOUNT, GROUP OVERALL SALE
  const totalCols = 4 + days.length + 3;
  const totalColIdx = totalCols - 2;
  const totalAmountColIdx = totalCols - 1;
  const groupTotalColIdx = totalCols;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Daily Breakdown');

  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 34;
  sheet.getColumn(3).width = 14;
  sheet.getColumn(4).width = 22;
  days.forEach((_, index) => {
    sheet.getColumn(5 + index).width = 12;
  });
  sheet.getColumn(totalColIdx).width = 16;
  sheet.getColumn(totalAmountColIdx).width = 18;
  sheet.getColumn(groupTotalColIdx).width = 20;

  let rowNum = 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const titleCell = sheet.getCell(rowNum, 1);
  const filterTitle = paymentFilter === 'cash' ? ' (Cash Sales)' : (paymentFilter === 'online' ? ' (Online Sales)' : ' (All Sales)');
  const dateRangeSuffix = dateRangeText ? ` (${dateRangeText})` : '';
  titleCell.value = warehouseName
    ? `Daily Breakdown${filterTitle} - ${monthName}${dateRangeSuffix} (${warehouseName})`
    : `Daily Breakdown${filterTitle} - ${monthName}${dateRangeSuffix}`;
  titleCell.font = { bold: true, size: 14, color: { argb: COLORS.bodyFont } };
  rowNum += 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const subtitleCell = sheet.getCell(rowNum, 1);
  const filterDesc = paymentFilter === 'cash' ? ' (Cash Sales)' : (paymentFilter === 'online' ? ' (Online Sales)' : ' (All Sales)');
  subtitleCell.value = dateRangeText
    ? `Daily breakdown of sales for date range: ${dateRangeText}${filterDesc}`
    : `Daily breakdown of sales for selected month${filterDesc}`;
  subtitleCell.font = { size: 10, color: { argb: 'FF6B7280' } };
  rowNum += 2;

  const headerRow = sheet.getRow(rowNum);
  headerRow.values = ['S.No', 'Item Name', 'Price', 'Group', ...days.map((d) => d.name.toUpperCase()), 'TOTAL', 'TOTAL AMOUNT', 'GROUP OVERALL SALE'];
  styleHeaderRow(headerRow, totalCols);
  headerRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.getCell(totalAmountColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(groupTotalColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  const headerRowNum = rowNum;
  rowNum += 1;

  const incomeRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 4);
  incomeRow.getCell(1).value = 'DAILY INCOME';
  styleSummaryLabelCell(incomeRow.getCell(1), COLORS.incomeFill, COLORS.incomeFont);
  let incomeTotal = 0;
  days.forEach((day, index) => {
    let dayRevenue = 0;
    sortedByGroupItems.forEach((itemName) => {
      const price = getProductPrice(itemName) || 0;
      const qtyMap =
        paymentFilter === 'cash'
          ? itemDailySalesCash?.get(itemName)
          : paymentFilter === 'online'
            ? itemDailySalesOnline?.get(itemName)
            : itemDailySales.get(itemName);
      const qty = qtyMap?.get(day.key) || 0;
      dayRevenue += qty * price;
    });
    incomeTotal += dayRevenue;
    const cell = incomeRow.getCell(5 + index);
    cell.value = dayRevenue > 0 ? formatCurrency(dayRevenue) : '-';
    styleCurrencyCell(cell, COLORS.incomeFill, COLORS.incomeFont);
  });
  const incomeTotalCell = incomeRow.getCell(totalColIdx);
  incomeTotalCell.value = formatCurrency(incomeTotal);
  styleCurrencyCell(incomeTotalCell, COLORS.incomeTotalFill, COLORS.incomeFont);
  const incomeAmountCell = incomeRow.getCell(totalAmountColIdx);
  incomeAmountCell.value = '';
  styleCurrencyCell(incomeAmountCell, COLORS.incomeTotalFill, COLORS.incomeFont);
  const incomeGroupCell = incomeRow.getCell(groupTotalColIdx);
  incomeGroupCell.value = '';
  styleCurrencyCell(incomeGroupCell, COLORS.incomeTotalFill, COLORS.incomeFont);
  rowNum += 1;

  const transferRow = sheet.getRow(rowNum);
  transferRow.getCell(1).value = '';
  styleSummaryLabelCell(transferRow.getCell(1), COLORS.transferFill, COLORS.transferFont, false);
  sheet.mergeCells(rowNum, 2, rowNum, 4);
  transferRow.getCell(2).value = 'College Transfers';
  styleSummaryLabelCell(transferRow.getCell(2), COLORS.transferFill, COLORS.transferFont);
  days.forEach((day, index) => {
    const transferRev = dailyTransferRevenue?.get(day.key) || 0;
    const cell = transferRow.getCell(5 + index);
    cell.value = transferRev > 0 ? formatCurrency(transferRev) : '-';
    styleCurrencyCell(cell, COLORS.transferFill, COLORS.transferFont, transferRev > 0);
  });
  const transferTotal = Array.from(dailyTransferRevenue?.values() || []).reduce((sum, rev) => sum + rev, 0);
  const transferTotalCell = transferRow.getCell(totalColIdx);
  transferTotalCell.value = formatCurrency(transferTotal);
  styleCurrencyCell(transferTotalCell, COLORS.transferTotalFill, COLORS.transferFont);
  const transferAmountCell = transferRow.getCell(totalAmountColIdx);
  transferAmountCell.value = '';
  styleCurrencyCell(transferAmountCell, COLORS.transferTotalFill, COLORS.transferFont);
  const transferGroupCell = transferRow.getCell(groupTotalColIdx);
  transferGroupCell.value = '';
  styleCurrencyCell(transferGroupCell, COLORS.transferTotalFill, COLORS.transferFont);
  rowNum += 1;

  const groupRuns = [];
  let currentRun = null;
  let grandTotalAmount = 0;

  sortedByGroupItems.forEach((itemName, itemIndex) => {
    const itemSales = itemDailySales.get(itemName) || new Map();
    const itemSalesCash = itemDailySalesCash?.get(itemName) || new Map();
    const itemSalesOnline = itemDailySalesOnline?.get(itemName) || new Map();
    const currentPrice = getProductPrice(itemName);
    const rawGroup = (getProductGroup(itemName) || '').trim();
    const groupDisplay = rawGroup || 'Ungrouped';
    const groupKey = rawGroup.toLowerCase();

    const rowTotal = Array.from(itemSales.values()).reduce((sum, qty) => sum + qty, 0);
    const rowCashTotal = Array.from(itemSalesCash.values()).reduce((sum, qty) => sum + qty, 0);
    const rowOnlineTotal = Array.from(itemSalesOnline.values()).reduce((sum, qty) => sum + qty, 0);
    const displayRowTotal = paymentFilter === 'cash' ? rowCashTotal : (paymentFilter === 'online' ? rowOnlineTotal : rowTotal);
    const rowAmount = displayRowTotal * (currentPrice || 0);
    grandTotalAmount += rowAmount;

    if (!currentRun || currentRun.groupKey !== groupKey) {
      currentRun = {
        groupKey,
        groupDisplay,
        startRow: rowNum,
        endRow: rowNum,
        sumQty: 0,
        sumAmount: 0,
      };
      groupRuns.push(currentRun);
    }
    currentRun.endRow = rowNum;
    currentRun.sumQty += displayRowTotal;
    currentRun.sumAmount += rowAmount;

    const itemRow = sheet.getRow(rowNum);
    const rowFill = itemIndex % 2 === 0 ? COLORS.evenRowFill : COLORS.oddRowFill;

    itemRow.height = 28;
    itemRow.getCell(1).value = itemIndex + 1;
    itemRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    itemRow.getCell(1).font = { size: 11, color: { argb: COLORS.bodyFont } };
    itemRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    applyBorder(itemRow.getCell(1));

    itemRow.getCell(2).value = itemName;
    itemRow.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    itemRow.getCell(2).font = { size: 11, color: { argb: COLORS.bodyFont } };
    itemRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
    applyBorder(itemRow.getCell(2));

    const priceCell = itemRow.getCell(3);
    priceCell.value = currentPrice > 0 ? Number(currentPrice) : '-';
    if (currentPrice > 0) {
      priceCell.numFmt = '#,##0.00';
    }
    priceCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    priceCell.font = { size: 10, color: { argb: currentPrice > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
    priceCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(priceCell);

    itemRow.getCell(4).value = groupDisplay;
    itemRow.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    itemRow.getCell(4).font = { size: 10, bold: Boolean(rawGroup), color: { argb: rawGroup ? 'FF0F766E' : COLORS.mutedFont } };
    itemRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'left' };
    applyBorder(itemRow.getCell(4));

    days.forEach((day, index) => {
      const qty = itemSales.get(day.key) || 0;
      const cashQty = itemSalesCash.get(day.key) || 0;
      const onlineQty = itemSalesOnline.get(day.key) || 0;
      const displayQty = paymentFilter === 'cash' ? cashQty : (paymentFilter === 'online' ? onlineQty : qty);
      const cell = itemRow.getCell(5 + index);
      styleQtyCellWithBreakdown(cell, rowFill, displayQty, paymentFilter === 'all' ? cashQty : 0, paymentFilter === 'all' ? onlineQty : 0, false, withCounts);
    });

    const totalCell = itemRow.getCell(totalColIdx);
    styleQtyCellWithBreakdown(totalCell, COLORS.totalColFill, displayRowTotal, paymentFilter === 'all' ? rowCashTotal : 0, paymentFilter === 'all' ? rowOnlineTotal : 0, true, withCounts);

    const totalAmountCell = itemRow.getCell(totalAmountColIdx);
    totalAmountCell.value = rowAmount > 0 ? Number(rowAmount) : '-';
    if (rowAmount > 0) {
      totalAmountCell.numFmt = '#,##0.00';
    }
    totalAmountCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalColFill } };
    totalAmountCell.font = { bold: true, size: 11, color: { argb: rowAmount > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
    totalAmountCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(totalAmountCell);

    // Apply border to groupTotal cell before merging
    applyBorder(itemRow.getCell(groupTotalColIdx));
    rowNum += 1;
  });

  // Merge and style Group Total cells for each group block
  groupRuns.forEach((run, runIdx) => {
    if (run.endRow > run.startRow) {
      sheet.mergeCells(run.startRow, groupTotalColIdx, run.endRow, groupTotalColIdx);
    }
    const groupCell = sheet.getCell(run.startRow, groupTotalColIdx);
    const boxFill = runIdx % 2 === 0 ? 'FFF0FDFA' : 'FFE6FFFA';
    groupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: boxFill } };
    groupCell.font = {
      bold: true,
      size: 11,
      color: { argb: run.sumAmount > 0 ? 'FF0F766E' : COLORS.mutedFont },
    };
    groupCell.alignment = { vertical: 'middle', horizontal: 'right' };

    groupCell.value = run.sumAmount > 0 ? formatCurrency(run.sumAmount) : '-';

    for (let r = run.startRow; r <= run.endRow; r += 1) {
      const c = sheet.getCell(r, groupTotalColIdx);
      c.border = {
        top: r === run.startRow ? { style: 'thin', color: { argb: 'FF99F6E4' } } : undefined,
        bottom: r === run.endRow ? { style: 'thin', color: { argb: 'FF99F6E4' } } : undefined,
        left: { style: 'thin', color: { argb: 'FF99F6E4' } },
        right: { style: 'thin', color: { argb: 'FF99F6E4' } },
      };
    }
  });

  const grandTotalRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 4);
  grandTotalRow.getCell(1).value = 'GRAND TOTAL';
  grandTotalRow.height = 28;
  styleSummaryLabelCell(grandTotalRow.getCell(1), COLORS.totalRowFill, COLORS.bodyFont);
  days.forEach((day, index) => {
    const dayTotal = dailyTotals.get(day.key) || 0;
    const dayCashTotal = dailyTotalsCash?.get(day.key) || 0;
    const dayOnlineTotal = dailyTotalsOnline?.get(day.key) || 0;
    const displayDayTotal = paymentFilter === 'cash' ? dayCashTotal : (paymentFilter === 'online' ? dayOnlineTotal : dayTotal);
    const cell = grandTotalRow.getCell(5 + index);
    styleQtyCellWithBreakdown(cell, COLORS.totalRowFill, displayDayTotal, paymentFilter === 'all' ? dayCashTotal : 0, paymentFilter === 'all' ? dayOnlineTotal : 0, true, withCounts);
  });
  const grandTotal = Array.from(dailyTotals.values()).reduce((sum, total) => sum + total, 0);
  const grandCashTotal = Array.from(dailyTotalsCash?.values() || []).reduce((sum, total) => sum + total, 0);
  const grandOnlineTotal = Array.from(dailyTotalsOnline?.values() || []).reduce((sum, total) => sum + total, 0);
  const displayGrandTotal = paymentFilter === 'cash' ? grandCashTotal : (paymentFilter === 'online' ? grandOnlineTotal : grandTotal);

  const grandTotalCell = grandTotalRow.getCell(totalColIdx);
  styleQtyCellWithBreakdown(grandTotalCell, COLORS.grandTotalColFill, displayGrandTotal, paymentFilter === 'all' ? grandCashTotal : 0, paymentFilter === 'all' ? grandOnlineTotal : 0, true, withCounts);

  const grandAmountCell = grandTotalRow.getCell(totalAmountColIdx);
  grandAmountCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
  grandAmountCell.font = { bold: true, size: 11, color: { argb: grandTotalAmount > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
  grandAmountCell.alignment = { vertical: 'middle', horizontal: 'right' };
  grandAmountCell.value = grandTotalAmount > 0 ? Number(grandTotalAmount) : '-';
  if (grandTotalAmount > 0) {
    grandAmountCell.numFmt = '#,##0.00';
  }
  applyBorder(grandAmountCell);

  const grandGroupTotalCell = grandTotalRow.getCell(groupTotalColIdx);
  grandGroupTotalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
  grandGroupTotalCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
  grandGroupTotalCell.alignment = { vertical: 'middle', horizontal: 'right' };
  grandGroupTotalCell.value = grandTotalAmount > 0 ? formatCurrency(grandTotalAmount) : '-';
  applyBorder(grandGroupTotalCell);

  sheet.views = [{ state: 'frozen', ySplit: headerRowNum, activeCell: 'A1' }];

  // ==========================================
  // SHEET 2: GST Calculation
  // ==========================================
  const colToLetter = (col) => {
    let temp = col;
    let letter = '';
    while (temp > 0) {
      const rem = (temp - 1) % 26;
      letter = String.fromCharCode(65 + rem) + letter;
      temp = Math.floor((temp - 1) / 26);
    }
    return letter;
  };

  // Aggregate Cash & Online sales amounts per group in the same order as Sheet 1
  const gstGroupMap = new Map();
  sortedByGroupItems.forEach((itemName) => {
    const itemSalesCash = itemDailySalesCash?.get(itemName) || new Map();
    const itemSalesOnline = itemDailySalesOnline?.get(itemName) || new Map();
    const currentPrice = getProductPrice(itemName) || 0;
    const rawGroup = (getProductGroup(itemName) || '').trim();
    const groupDisplay = rawGroup || 'Ungrouped';
    const groupKey = rawGroup.toLowerCase();

    const rowCashQty = Array.from(itemSalesCash.values()).reduce((sum, q) => sum + q, 0);
    const rowOnlineQty = Array.from(itemSalesOnline.values()).reduce((sum, q) => sum + q, 0);
    const cashAmt = rowCashQty * currentPrice;
    const onlineAmt = rowOnlineQty * currentPrice;

    if (!gstGroupMap.has(groupKey)) {
      gstGroupMap.set(groupKey, {
        name: groupDisplay,
        cashAmount: 0,
        onlineAmount: 0,
      });
    }
    const entry = gstGroupMap.get(groupKey);
    entry.cashAmount += cashAmt;
    entry.onlineAmount += onlineAmt;
  });

  const gstGroups = Array.from(gstGroupMap.values());
  if (gstGroups.length === 0) {
    gstGroups.push({ name: 'All Items', cashAmount: 0, onlineAmount: 0 });
  }

  const gstTotalCols = 1 + gstGroups.length + 1;
  const gstTotalColIdx = gstTotalCols;
  const firstGrpColLetter = colToLetter(2);
  const lastGrpColLetter = colToLetter(1 + gstGroups.length);

  const gstSheet = workbook.addWorksheet('GST Calculation');
  gstSheet.getColumn(1).width = 30;
  gstGroups.forEach((_, idx) => {
    gstSheet.getColumn(2 + idx).width = 22;
  });
  gstSheet.getColumn(gstTotalColIdx).width = 22;

  let gstRowNum = 1;

  gstSheet.mergeCells(gstRowNum, 1, gstRowNum, gstTotalCols);
  const gstTitleCell = gstSheet.getCell(gstRowNum, 1);
  gstTitleCell.value = warehouseName
    ? `GST Calculation${filterTitle} - ${monthName}${dateRangeSuffix} (${warehouseName})`
    : `GST Calculation${filterTitle} - ${monthName}${dateRangeSuffix}`;
  gstTitleCell.font = { bold: true, size: 14, color: { argb: COLORS.bodyFont } };
  gstRowNum += 1;

  gstSheet.mergeCells(gstRowNum, 1, gstRowNum, gstTotalCols);
  const gstSubtitleCell = gstSheet.getCell(gstRowNum, 1);
  gstSubtitleCell.value = `Group-wise Sales Summary & Inclusive GST @ 5%${filterDesc}`;
  gstSubtitleCell.font = { size: 10, color: { argb: 'FF6B7280' } };
  gstRowNum += 2;

  // Tax Status Toggle Row (defaults to Taxable for all groups; editable dropdown in Excel)
  const taxStatusRowNum = gstRowNum;
  const taxStatusRow = gstSheet.getRow(taxStatusRowNum);
  taxStatusRow.height = 22;
  taxStatusRow.getCell(1).value = 'Tax Status';
  taxStatusRow.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF0F766E' } };
  taxStatusRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
  taxStatusRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(taxStatusRow.getCell(1));

  gstGroups.forEach((_, idx) => {
    const cell = taxStatusRow.getCell(2 + idx);
    cell.value = 'Taxable';
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F766E' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: ['"Taxable,Exempted"'],
    };
    applyBorder(cell);
  });
  const taxStatusTotalCell = taxStatusRow.getCell(gstTotalColIdx);
  taxStatusTotalCell.value = '';
  taxStatusTotalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
  applyBorder(taxStatusTotalCell);
  gstRowNum += 1;

  // Group Header Row
  const gstHeaderRow = gstSheet.getRow(gstRowNum);
  gstHeaderRow.values = ['Payment Mode', ...gstGroups.map((g) => g.name), 'Total'];
  styleHeaderRow(gstHeaderRow, gstTotalCols);
  gstHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  gstGroups.forEach((_, idx) => {
    gstHeaderRow.getCell(2 + idx).alignment = { vertical: 'middle', horizontal: 'right' };
  });
  gstHeaderRow.getCell(gstTotalColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  gstRowNum += 1;

  const firstPaymentRowNum = gstRowNum;
  let totalCashRowSum = 0;
  let totalOnlineRowSum = 0;

  const addPaymentModeRow = (label, getGroupAmount, rowFill) => {
    const row = gstSheet.getRow(gstRowNum);
    row.height = 24;
    const labelCell = row.getCell(1);
    labelCell.value = label;
    labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    labelCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    labelCell.alignment = { vertical: 'middle', horizontal: 'left' };
    applyBorder(labelCell);

    let rowSum = 0;
    gstGroups.forEach((grp, idx) => {
      const amt = Number(getGroupAmount(grp) || 0);
      rowSum += amt;
      const cell = row.getCell(2 + idx);
      cell.value = amt;
      cell.numFmt = '#,##0.00';
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
      cell.font = { size: 11, color: { argb: amt > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      applyBorder(cell);
    });

    const totalCell = row.getCell(gstTotalColIdx);
    totalCell.value = {
      formula: `SUM(${firstGrpColLetter}${gstRowNum}:${lastGrpColLetter}${gstRowNum})`,
      result: rowSum,
    };
    totalCell.numFmt = '#,##0.00';
    totalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalColFill } };
    totalCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    totalCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(totalCell);

    gstRowNum += 1;
    return rowSum;
  };

  if (paymentFilter === 'all' || paymentFilter === 'cash') {
    totalCashRowSum = addPaymentModeRow('Cash Sales', (g) => g.cashAmount, COLORS.evenRowFill);
  }
  if (paymentFilter === 'all' || paymentFilter === 'online') {
    totalOnlineRowSum = addPaymentModeRow('Online Sales', (g) => g.onlineAmount, COLORS.oddRowFill);
  }

  const lastPaymentRowNum = gstRowNum - 1;
  const groupTotalRowNum = gstRowNum;
  const groupTotalRow = gstSheet.getRow(groupTotalRowNum);
  groupTotalRow.height = 26;
  const groupTotalLabel = groupTotalRow.getCell(1);
  groupTotalLabel.value = 'Total';
  groupTotalLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalRowFill } };
  groupTotalLabel.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
  groupTotalLabel.alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(groupTotalLabel);

  let allGroupsCombinedTotal = 0;
  gstGroups.forEach((grp, idx) => {
    const colLetter = colToLetter(2 + idx);
    const grpSum =
      (paymentFilter === 'all' || paymentFilter === 'cash' ? grp.cashAmount : 0) +
      (paymentFilter === 'all' || paymentFilter === 'online' ? grp.onlineAmount : 0);
    allGroupsCombinedTotal += grpSum;

    const cell = groupTotalRow.getCell(2 + idx);
    cell.value = {
      formula: `SUM(${colLetter}${firstPaymentRowNum}:${colLetter}${lastPaymentRowNum})`,
      result: grpSum,
    };
    cell.numFmt = '#,##0.00';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalRowFill } };
    cell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(cell);
  });

  const grandSumResult = totalCashRowSum + totalOnlineRowSum;
  const grandTotalColCell = groupTotalRow.getCell(gstTotalColIdx);
  grandTotalColCell.value = {
    formula: `SUM(${firstGrpColLetter}${groupTotalRowNum}:${lastGrpColLetter}${groupTotalRowNum})`,
    result: grandSumResult,
  };
  grandTotalColCell.numFmt = '#,##0.00';
  grandTotalColCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
  grandTotalColCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
  grandTotalColCell.alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(grandTotalColCell);

  gstRowNum += 2;

  // GST Calculation Section (Inclusive 5% GST: Base = Sales * 100 / 105, GST = Sales - Base)
  const calcHeaderRow = gstSheet.getRow(gstRowNum);
  calcHeaderRow.height = 24;
  gstSheet.mergeCells(gstRowNum, 1, gstRowNum, 2);
  calcHeaderRow.getCell(1).value = 'GST Calculation (Inclusive @ 5%)';
  calcHeaderRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerFill } };
  calcHeaderRow.getCell(1).font = { bold: true, size: 11, color: { argb: COLORS.headerFont } };
  calcHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(calcHeaderRow.getCell(1));
  applyBorder(calcHeaderRow.getCell(2));
  gstRowNum += 1;

  const baseSalesAmt = Math.round((allGroupsCombinedTotal * 100) / 105 * 100) / 100;
  const gstAmt = Math.round((allGroupsCombinedTotal - baseSalesAmt) * 100) / 100;

  const taxableRowNum = gstRowNum;
  const taxableRow = gstSheet.getRow(taxableRowNum);
  taxableRow.height = 22;
  taxableRow.getCell(1).value = 'Taxable Sales (Incl. GST)';
  taxableRow.getCell(1).font = { size: 11, color: { argb: COLORS.bodyFont } };
  taxableRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(taxableRow.getCell(1));
  taxableRow.getCell(2).value = {
    formula: `SUMIF(${firstGrpColLetter}${taxStatusRowNum}:${lastGrpColLetter}${taxStatusRowNum},"Taxable",${firstGrpColLetter}${groupTotalRowNum}:${lastGrpColLetter}${groupTotalRowNum})`,
    result: allGroupsCombinedTotal,
  };
  taxableRow.getCell(2).numFmt = '#,##0.00';
  taxableRow.getCell(2).font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
  taxableRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(taxableRow.getCell(2));
  gstRowNum += 1;

  const baseRowNum = gstRowNum;
  const baseRow = gstSheet.getRow(baseRowNum);
  baseRow.height = 22;
  baseRow.getCell(1).value = `Sales for ${monthName} (Base Price)`;
  baseRow.getCell(1).font = { size: 11, color: { argb: COLORS.bodyFont } };
  baseRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(baseRow.getCell(1));
  baseRow.getCell(2).value = {
    formula: `ROUND(B${taxableRowNum}*100/105,2)`,
    result: baseSalesAmt,
  };
  baseRow.getCell(2).numFmt = '#,##0.00';
  baseRow.getCell(2).font = { size: 11, color: { argb: COLORS.bodyFont } };
  baseRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(baseRow.getCell(2));
  gstRowNum += 1;

  const gstAmtRowNum = gstRowNum;
  const gstAmtRow = gstSheet.getRow(gstAmtRowNum);
  gstAmtRow.height = 22;
  gstAmtRow.getCell(1).value = '(+) GST @ 5%';
  gstAmtRow.getCell(1).font = { size: 11, color: { argb: COLORS.bodyFont } };
  gstAmtRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(gstAmtRow.getCell(1));
  gstAmtRow.getCell(2).value = {
    formula: `B${taxableRowNum}-B${baseRowNum}`,
    result: gstAmt,
  };
  gstAmtRow.getCell(2).numFmt = '#,##0.00';
  gstAmtRow.getCell(2).font = { size: 11, color: { argb: COLORS.bodyFont } };
  gstAmtRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(gstAmtRow.getCell(2));
  gstRowNum += 1;

  const totalWithGstRowNum = gstRowNum;
  const totalWithGstRow = gstSheet.getRow(totalWithGstRowNum);
  totalWithGstRow.height = 24;
  totalWithGstRow.getCell(1).value = 'Total (Base + GST)';
  totalWithGstRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.incomeFill } };
  totalWithGstRow.getCell(1).font = { bold: true, size: 11, color: { argb: COLORS.incomeFont } };
  totalWithGstRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  applyBorder(totalWithGstRow.getCell(1));
  totalWithGstRow.getCell(2).value = {
    formula: `B${baseRowNum}+B${gstAmtRowNum}`,
    result: allGroupsCombinedTotal,
  };
  totalWithGstRow.getCell(2).numFmt = '#,##0.00';
  totalWithGstRow.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.incomeTotalFill } };
  totalWithGstRow.getCell(2).font = { bold: true, size: 11, color: { argb: COLORS.incomeFont } };
  totalWithGstRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorder(totalWithGstRow.getCell(2));

  gstSheet.views = [{ state: 'frozen', ySplit: taxStatusRowNum + 1, activeCell: 'A1' }];

  const dateStamp = new Date().toISOString().split('T')[0];
  const monthPart = sanitizeFilename(monthName);
  const dateRangePart = dateRangeText ? `_${sanitizeFilename(dateRangeText)}` : '';
  const warehousePart = warehouseName ? `_${sanitizeFilename(warehouseName)}` : '';
  const filterPart = paymentFilter !== 'all' ? `_${paymentFilter}` : '';
  await downloadWorkbook(workbook, `Daily_Breakdown_${monthPart}${dateRangePart}${warehousePart}${filterPart}_${dateStamp}.xlsx`);
};
