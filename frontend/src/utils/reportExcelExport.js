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
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  } else {
    cell.value = qty > 0 ? qty : '-';
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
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

  sheet.views = [{ state: 'frozen', xSplit: 4, ySplit: headerRowNum, activeCell: `E${headerRowNum + 1}` }];

  const dateStamp = new Date().toISOString().split('T')[0];
  const warehousePart = warehouseName ? `_${sanitizeFilename(warehouseName)}` : '';
  await downloadWorkbook(workbook, `Monthly_Sale_Report${warehousePart}_${dateStamp}.xlsx`);
};

export const exportDailyBreakdownReportExcel = async ({
  report,
  formatCurrency,
  getProductPrice,
  getProductGst = () => 0,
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
    dailyCashRevenue,
    dailyOnlineRevenue,
    dailyTransferRevenue,
    monthName,
    dateRangeText,
  } = report;

  // Sort items by GST % descending (e.g. 5% first, then 0%), then alphabetically by Item Name
  const sortedItems = [...items].sort((a, b) => {
    const gstDiff = (Number(getProductGst(b)) || 0) - (Number(getProductGst(a)) || 0);
    if (gstDiff !== 0) return gstDiff;
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  });

  // Columns: S.No (1), Item Name (2), Price (3), GST % (4), Days (5..4+days.length), TOTAL, BASE PRICE, GST, TOTAL AMOUNT
  const totalCols = 4 + days.length + 4;
  const totalColIdx = totalCols - 3;
  const basePriceColIdx = totalCols - 2;
  const gstAmountColIdx = totalCols - 1;
  const totalAmountColIdx = totalCols;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Daily Breakdown');

  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 34;
  sheet.getColumn(3).width = 14;
  sheet.getColumn(4).width = 11;
  days.forEach((_, index) => {
    sheet.getColumn(5 + index).width = 16;
  });
  sheet.getColumn(totalColIdx).width = 14;
  sheet.getColumn(basePriceColIdx).width = 16;
  sheet.getColumn(gstAmountColIdx).width = 14;
  sheet.getColumn(totalAmountColIdx).width = 18;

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

  const incomeRow = sheet.getRow(rowNum);
  sheet.mergeCells(rowNum, 1, rowNum, 4);
  incomeRow.getCell(1).value = 'DAILY INCOME';
  styleSummaryLabelCell(incomeRow.getCell(1), COLORS.incomeFill, COLORS.incomeFont);
  let incomeTotal = 0;
  days.forEach((day, index) => {
    let dayRevenue = 0;
    sortedItems.forEach((itemName) => {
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
  [basePriceColIdx, gstAmountColIdx, totalAmountColIdx].forEach((colIdx) => {
    const c = incomeRow.getCell(colIdx);
    c.value = '';
    styleCurrencyCell(c, COLORS.incomeTotalFill, COLORS.incomeFont);
  });
  rowNum += 1;

  // Distinguished Cash / Online row (transaction payment amounts, independent of item price/quantity)
  const paymentSplitRow = sheet.getRow(rowNum);
  paymentSplitRow.height = 34;
  sheet.mergeCells(rowNum, 1, rowNum, 4);
  paymentSplitRow.getCell(1).value = 'Cash / Online Sales';
  styleSummaryLabelCell(paymentSplitRow.getCell(1), 'FFEFF6FF', 'FF1E40AF');
  let totalCashCollected = 0;
  let totalOnlineCollected = 0;
  days.forEach((day, index) => {
    const cashVal = Number(dailyCashRevenue?.get(day.key) || 0);
    const onlineVal = Number(dailyOnlineRevenue?.get(day.key) || 0);
    totalCashCollected += cashVal;
    totalOnlineCollected += onlineVal;
    const cell = paymentSplitRow.getCell(5 + index);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.font = { bold: true, size: 9, color: { argb: (cashVal > 0 || onlineVal > 0) ? 'FF1E40AF' : COLORS.mutedFont } };
    cell.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };
    cell.value = (cashVal > 0 || onlineVal > 0)
      ? `Cash: ${formatCurrency(cashVal)}\nOnline: ${formatCurrency(onlineVal)}`
      : '-';
    applyBorder(cell);
  });
  const paymentSplitTotalCell = paymentSplitRow.getCell(totalColIdx);
  paymentSplitTotalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  paymentSplitTotalCell.font = { bold: true, size: 9, color: { argb: 'FF1E40AF' } };
  paymentSplitTotalCell.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };
  paymentSplitTotalCell.value = (totalCashCollected > 0 || totalOnlineCollected > 0)
    ? `Cash: ${formatCurrency(totalCashCollected)}\nOnline: ${formatCurrency(totalOnlineCollected)}`
    : '-';
  applyBorder(paymentSplitTotalCell);
  [basePriceColIdx, gstAmountColIdx, totalAmountColIdx].forEach((colIdx) => {
    const c = paymentSplitRow.getCell(colIdx);
    c.value = '';
    styleCurrencyCell(c, 'FFDBEAFE', 'FF1E40AF');
  });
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
  [basePriceColIdx, gstAmountColIdx, totalAmountColIdx].forEach((colIdx) => {
    const c = transferRow.getCell(colIdx);
    c.value = '';
    styleCurrencyCell(c, COLORS.transferTotalFill, COLORS.transferFont);
  });
  rowNum += 1;

  const headerRow = sheet.getRow(rowNum);
  headerRow.values = ['S.No', 'Item Name', 'Price', 'GST %', ...days.map((d) => d.name.toUpperCase()), 'TOTAL', 'BASE PRICE', 'GST', 'TOTAL AMOUNT'];
  styleHeaderRow(headerRow, totalCols);
  headerRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
  days.forEach((_, index) => {
    headerRow.getCell(5 + index).alignment = { vertical: 'middle', horizontal: 'center' };
  });
  headerRow.getCell(totalColIdx).alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.getCell(basePriceColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(gstAmountColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(totalAmountColIdx).alignment = { vertical: 'middle', horizontal: 'right' };
  const headerRowNum = rowNum;
  rowNum += 1;

  let grandBasePrice = 0;
  let grandGstAmount = 0;
  let grandTotalAmount = 0;
  const gstSlabMap = new Map();

  sortedItems.forEach((itemName, itemIndex) => {
    const itemSales = itemDailySales.get(itemName) || new Map();
    const itemSalesCash = itemDailySalesCash?.get(itemName) || new Map();
    const itemSalesOnline = itemDailySalesOnline?.get(itemName) || new Map();
    const currentPrice = getProductPrice(itemName);
    const gstRate = Number(getProductGst(itemName)) || 0;

    const rowTotal = Array.from(itemSales.values()).reduce((sum, qty) => sum + qty, 0);
    const rowCashTotal = Array.from(itemSalesCash.values()).reduce((sum, qty) => sum + qty, 0);
    const rowOnlineTotal = Array.from(itemSalesOnline.values()).reduce((sum, qty) => sum + qty, 0);
    const displayRowTotal = paymentFilter === 'cash' ? rowCashTotal : (paymentFilter === 'online' ? rowOnlineTotal : rowTotal);
    const rowAmount = Math.round(displayRowTotal * (currentPrice || 0) * 100) / 100;
    const rowBasePrice = gstRate > 0 ? Math.round((rowAmount * 100 / (100 + gstRate)) * 100) / 100 : rowAmount;
    const rowGstAmount = Math.round((rowAmount - rowBasePrice) * 100) / 100;

    grandBasePrice += rowBasePrice;
    grandGstAmount += rowGstAmount;
    grandTotalAmount += rowAmount;

    if (!gstSlabMap.has(gstRate)) {
      gstSlabMap.set(gstRate, {
        gstRate,
        label: gstRate === 0 ? '0% GST (Exempted)' : `${gstRate}% GST`,
        basePrice: 0,
        gstAmount: 0,
        totalAmount: 0,
      });
    }
    const slabEntry = gstSlabMap.get(gstRate);
    slabEntry.basePrice += rowBasePrice;
    slabEntry.gstAmount += rowGstAmount;
    slabEntry.totalAmount += rowAmount;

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

    const gstPctCell = itemRow.getCell(4);
    gstPctCell.value = gstRate;
    gstPctCell.numFmt = '0"%"';
    gstPctCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    gstPctCell.font = { size: 10, bold: gstRate > 0, color: { argb: gstRate > 0 ? 'FFB45309' : COLORS.mutedFont } };
    gstPctCell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyBorder(gstPctCell);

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

    const styleAmountCell = (cell, val, isBold = false) => {
      cell.value = val > 0 ? Number(val) : (val === 0 && rowAmount > 0 ? 0 : '-');
      if (typeof cell.value === 'number') {
        cell.numFmt = '#,##0.00';
      }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalColFill } };
      cell.font = { bold: isBold, size: 11, color: { argb: val > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      applyBorder(cell);
    };

    styleAmountCell(itemRow.getCell(basePriceColIdx), rowBasePrice, false);
    styleAmountCell(itemRow.getCell(gstAmountColIdx), rowGstAmount, false);
    styleAmountCell(itemRow.getCell(totalAmountColIdx), rowAmount, true);

    rowNum += 1;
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

  const styleGrandAmountCell = (colIdx, val) => {
    const cell = grandTotalRow.getCell(colIdx);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
    cell.font = { bold: true, size: 11, color: { argb: val > 0 ? COLORS.bodyFont : COLORS.mutedFont } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
    cell.value = val > 0 ? Number(val) : (grandTotalAmount > 0 ? 0 : '-');
    if (typeof cell.value === 'number') {
      cell.numFmt = '#,##0.00';
    }
    applyBorder(cell);
  };

  styleGrandAmountCell(basePriceColIdx, Math.round(grandBasePrice * 100) / 100);
  styleGrandAmountCell(gstAmountColIdx, Math.round(grandGstAmount * 100) / 100);
  styleGrandAmountCell(totalAmountColIdx, Math.round(grandTotalAmount * 100) / 100);

  sheet.views = [{ state: 'frozen', xSplit: 4, ySplit: headerRowNum, activeCell: `E${headerRowNum + 1}` }];

  // ==========================================
  // SHEET 2: GST Calculation
  // ==========================================
  const gstSlabs = Array.from(gstSlabMap.values()).sort((a, b) => a.gstRate - b.gstRate);
  const gstSheet = workbook.addWorksheet('GST Calculation');
  gstSheet.getColumn(1).width = 30;
  gstSheet.getColumn(2).width = 22;
  gstSheet.getColumn(3).width = 20;
  gstSheet.getColumn(4).width = 22;

  let gstRowNum = 1;

  gstSheet.mergeCells(gstRowNum, 1, gstRowNum, 4);
  const gstTitleRow = gstSheet.getRow(gstRowNum);
  gstTitleRow.height = 28;
  const gstTitleCell = gstSheet.getCell(gstRowNum, 1);
  gstTitleCell.value = `GST Calculation for the month of ${monthName}`;
  gstTitleCell.font = { bold: true, size: 14, color: { argb: COLORS.bodyFont } };
  gstTitleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  gstRowNum += 1;

  if (warehouseName || dateRangeText) {
    gstSheet.mergeCells(gstRowNum, 1, gstRowNum, 4);
    const gstSubRow = gstSheet.getRow(gstRowNum);
    gstSubRow.height = 20;
    const gstSubCell = gstSheet.getCell(gstRowNum, 1);
    const subParts = [];
    if (warehouseName) subParts.push(warehouseName);
    if (dateRangeText) subParts.push(dateRangeText);
    gstSubCell.value = subParts.join(' • ');
    gstSubCell.font = { size: 10, color: { argb: 'FF6B7280' } };
    gstSubCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    gstRowNum += 1;
  }

  gstRowNum += 1;

  const gstHeaderRow = gstSheet.getRow(gstRowNum);
  gstHeaderRow.height = 28;
  gstHeaderRow.values = ['GST Slab', 'Base Price', 'GST', 'Total Amount'];
  styleHeaderRow(gstHeaderRow, 4);
  gstHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  gstHeaderRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  gstHeaderRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
  gstHeaderRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  const gstHeaderRowNum = gstRowNum;
  gstRowNum += 1;

  const firstSlabRowNum = gstRowNum;
  gstSlabs.forEach((slab, idx) => {
    const row = gstSheet.getRow(gstRowNum);
    const rowFill = idx % 2 === 0 ? COLORS.evenRowFill : COLORS.oddRowFill;
    row.height = 26;

    const slabCell = row.getCell(1);
    slabCell.value = slab.label;
    slabCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    slabCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    slabCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    applyBorder(slabCell);

    const baseVal = Math.round(slab.basePrice * 100) / 100;
    const gstVal = Math.round(slab.gstAmount * 100) / 100;
    const totalVal = Math.round(slab.totalAmount * 100) / 100;

    const baseCell = row.getCell(2);
    baseCell.value = baseVal;
    baseCell.numFmt = '#,##0.00';
    baseCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    baseCell.font = { size: 11, color: { argb: COLORS.bodyFont } };
    baseCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(baseCell);

    const gstCell = row.getCell(3);
    gstCell.value = gstVal;
    gstCell.numFmt = '#,##0.00';
    gstCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    gstCell.font = { size: 11, color: { argb: COLORS.bodyFont } };
    gstCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(gstCell);

    const totalCell = row.getCell(4);
    totalCell.value = { formula: `B${gstRowNum}+C${gstRowNum}`, result: totalVal };
    totalCell.numFmt = '#,##0.00';
    totalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.totalColFill } };
    totalCell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    totalCell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(totalCell);

    gstRowNum += 1;
  });

  const lastSlabRowNum = Math.max(firstSlabRowNum, gstRowNum - 1);
  const gstGrandRow = gstSheet.getRow(gstRowNum);
  gstGrandRow.height = 28;
  const gstGrandLabel = gstGrandRow.getCell(1);
  gstGrandLabel.value = 'Total';
  gstGrandLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
  gstGrandLabel.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
  gstGrandLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  applyBorder(gstGrandLabel);

  const styleGstTotalCell = (colIdx, colLetter, resultVal) => {
    const cell = gstGrandRow.getCell(colIdx);
    cell.value = gstSlabs.length > 0
      ? { formula: `SUM(${colLetter}${firstSlabRowNum}:${colLetter}${lastSlabRowNum})`, result: resultVal }
      : 0;
    cell.numFmt = '#,##0.00';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
    cell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorder(cell);
  };

  styleGstTotalCell(2, 'B', Math.round(grandBasePrice * 100) / 100);
  styleGstTotalCell(3, 'C', Math.round(grandGstAmount * 100) / 100);
  styleGstTotalCell(4, 'D', Math.round(grandTotalAmount * 100) / 100);

  gstSheet.views = [{ state: 'frozen', ySplit: gstHeaderRowNum, activeCell: 'A1' }];

  const dateStamp = new Date().toISOString().split('T')[0];
  const monthPart = sanitizeFilename(monthName);
  const dateRangePart = dateRangeText ? `_${sanitizeFilename(dateRangeText)}` : '';
  const warehousePart = warehouseName ? `_${sanitizeFilename(warehouseName)}` : '';
  const filterPart = paymentFilter !== 'all' ? `_${paymentFilter}` : '';
  await downloadWorkbook(workbook, `Daily_Breakdown_${monthPart}${dateRangePart}${warehousePart}${filterPart}_${dateStamp}.xlsx`);
};

export const exportStockReportExcel = async ({
  rows = [],
  mode = 'daily',
  periodLabel = '',
  warehouseName = '',
}) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(mode === 'daily' ? 'Daily Stock Report' : 'Monthly Stock Report');

  const totalCols = 7;
  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 36;
  sheet.getColumn(3).width = 16;
  sheet.getColumn(4).width = 16;
  sheet.getColumn(5).width = 16;
  sheet.getColumn(6).width = 16;
  sheet.getColumn(7).width = 18;

  let rowNum = 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const titleRow = sheet.getRow(rowNum);
  titleRow.height = 26;
  const titleCell = sheet.getCell(rowNum, 1);
  const modeLabel = mode === 'daily' ? 'Daily' : 'Month Wise';
  titleCell.value = warehouseName
    ? `Stock Report (${modeLabel}) - ${periodLabel} (${warehouseName})`
    : `Stock Report (${modeLabel}) - ${periodLabel}`;
  titleCell.font = { bold: true, size: 14, color: { argb: COLORS.bodyFont } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  rowNum += 1;

  sheet.mergeCells(rowNum, 1, rowNum, totalCols);
  const subRow = sheet.getRow(rowNum);
  subRow.height = 18;
  const subCell = sheet.getCell(rowNum, 1);
  subCell.value = `Opening Stock + Stock Inward - Sales Outward = Closing Stock`;
  subCell.font = { size: 10, color: { argb: 'FF6B7280' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left' };
  rowNum += 2;

  const headerRow = sheet.getRow(rowNum);
  headerRow.height = 26;
  headerRow.values = ['S.No', 'Product Name', 'Opening Stock', 'Stock Inward', 'Sales Outward', 'Closing Stock', 'Current Live Stock'];
  styleHeaderRow(headerRow, totalCols);
  headerRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
  [3, 4, 5, 6, 7].forEach((c) => {
    headerRow.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
  });
  const headerRowNum = rowNum;
  rowNum += 1;

  const firstDataRowNum = rowNum;
  let totalOpening = 0;
  let totalInward = 0;
  let totalOutward = 0;
  let totalClosing = 0;
  let totalLive = 0;

  rows.forEach((item, index) => {
    const row = sheet.getRow(rowNum);
    const rowFill = index % 2 === 0 ? COLORS.evenRowFill : COLORS.oddRowFill;
    row.height = 24;

    totalOpening += item.openingStock;
    totalInward += item.inward;
    totalOutward += item.outward;
    totalClosing += item.closingStock;
    totalLive += item.currentStock;

    const snoCell = row.getCell(1);
    snoCell.value = index + 1;
    snoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    snoCell.font = { size: 11, color: { argb: COLORS.bodyFont } };
    snoCell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyBorder(snoCell);

    const nameCell = row.getCell(2);
    nameCell.value = item.name;
    nameCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
    nameCell.font = { size: 11, color: { argb: COLORS.bodyFont } };
    nameCell.alignment = { vertical: 'middle', horizontal: 'left' };
    applyBorder(nameCell);

    const styleNumCell = (colIdx, val, color = COLORS.bodyFont, bold = false, fillOverride = null) => {
      const cell = row.getCell(colIdx);
      cell.value = val;
      cell.numFmt = '#,##0';
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillOverride || rowFill } };
      cell.font = { bold, size: 11, color: { argb: val === 0 ? COLORS.mutedFont : color } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      applyBorder(cell);
    };

    styleNumCell(3, item.openingStock);
    styleNumCell(4, item.inward, 'FF15803D', item.inward > 0);
    styleNumCell(5, item.outward, 'FFB91C1C', item.outward > 0);
    styleNumCell(6, item.closingStock, COLORS.bodyFont, true, COLORS.totalColFill);
    styleNumCell(7, item.currentStock, 'FF1D4ED8', false);

    rowNum += 1;
  });

  const lastDataRowNum = Math.max(firstDataRowNum, rowNum - 1);
  const grandRow = sheet.getRow(rowNum);
  grandRow.height = 26;
  sheet.mergeCells(rowNum, 1, rowNum, 2);
  grandRow.getCell(1).value = 'GRAND TOTAL';
  styleSummaryLabelCell(grandRow.getCell(1), COLORS.grandTotalColFill, COLORS.bodyFont);
  applyBorder(grandRow.getCell(2));

  const totalsMap = [
    { col: 3, letter: 'C', val: totalOpening },
    { col: 4, letter: 'D', val: totalInward },
    { col: 5, letter: 'E', val: totalOutward },
    { col: 6, letter: 'F', val: totalClosing },
    { col: 7, letter: 'G', val: totalLive },
  ];
  totalsMap.forEach(({ col, letter, val }) => {
    const cell = grandRow.getCell(col);
    cell.value = rows.length > 0
      ? { formula: `SUM(${letter}${firstDataRowNum}:${letter}${lastDataRowNum})`, result: val }
      : 0;
    cell.numFmt = '#,##0';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.grandTotalColFill } };
    cell.font = { bold: true, size: 11, color: { argb: COLORS.bodyFont } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyBorder(cell);
  });

  sheet.views = [{ state: 'frozen', ySplit: headerRowNum, activeCell: 'A1' }];

  const dateStamp = new Date().toISOString().split('T')[0];
  const periodPart = sanitizeFilename(periodLabel || modeLabel);
  const warehousePart = warehouseName ? `_${sanitizeFilename(warehouseName)}` : '';
  await downloadWorkbook(workbook, `Stock_Report_${modeLabel}_${periodPart}${warehousePart}_${dateStamp}.xlsx`);
};
