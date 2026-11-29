import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {CurrencyCode, InventoryItem, MonthlyReportSummary} from '../types';

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const symbol = currency === 'USD' ? '$' : '₱';
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${symbol}${formatted}`;
}

export function formatPdfCurrency(amount: number, currency: CurrencyCode): string {
  const prefix = currency === 'USD' ? 'USD ' : 'PHP ';
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}${formatted}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportInventoryCSV(
  items: InventoryItem[],
  currency: CurrencyCode,
  categoryFilter: string,
): void {
  const headers = [
    'Brand Name',
    'Model Name',
    'Category',
    'Display Qty',
    'Stock Qty',
    'Total Qty',
    `Unit Price (${currency})`,
    `Display Value (${currency})`,
    `Stock Value (${currency})`,
    `Total Value (${currency})`,
    'Last Updated',
    'Updated By',
  ];

  const rows = items.map((item) => {
    const displayVal = item.displayQty * item.unitPrice;
    const stockVal = item.stockQty * item.unitPrice;
    return [
      item.brand,
      item.model,
      item.category,
      item.displayQty,
      item.stockQty,
      item.displayQty + item.stockQty,
      item.unitPrice.toFixed(2),
      displayVal.toFixed(2),
      stockVal.toFixed(2),
      (displayVal + stockVal).toFixed(2),
      formatDateTime(item.updatedAt),
      item.updatedBy,
    ];
  });

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csvLines}`], {type: 'text/csv;charset=utf-8;'});
  const suffix = categoryFilter === 'All' ? 'all' : categoryFilter.toLowerCase().replace(/\s+/g, '-');
  triggerBlobDownload(blob, `fc-home-center-inventory-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportInventoryPDF(
  items: InventoryItem[],
  currency: CurrencyCode,
  categoryFilter: string,
): void {
  const doc = new jsPDF({orientation: 'landscape', unit: 'pt', format: 'a4'});

  doc.setFillColor(11, 30, 64);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FC HOME CENTER — INVENTORY VALUATION REPORT', 40, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Category Scope: ${categoryFilter === 'All' ? 'All Categories' : categoryFilter}   |   Generated: ${new Date().toLocaleString('en-US')}`,
    40,
    50,
  );

  const totalDisplayVal = items.reduce((s, i) => s + i.displayQty * i.unitPrice, 0);
  const totalStockVal = items.reduce((s, i) => s + i.stockQty * i.unitPrice, 0);
  const totalUnits = items.reduce((s, i) => s + i.displayQty + i.stockQty, 0);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    `Total SKUs: ${items.length}   |   Total Units: ${totalUnits}   |   Display Value: ${formatPdfCurrency(totalDisplayVal, currency)}   |   Stock Value: ${formatPdfCurrency(totalStockVal, currency)}   |   Combined Value: ${formatPdfCurrency(totalDisplayVal + totalStockVal, currency)}`,
    40,
    90,
  );

  autoTable(doc, {
    startY: 106,
    head: [
      [
        'Brand',
        'Model',
        'Category',
        'Display',
        'Stock',
        'Unit Price',
        'Display Value',
        'Stock Value',
        'Total Value',
      ],
    ],
    body: items.map((item) => {
      const dVal = item.displayQty * item.unitPrice;
      const sVal = item.stockQty * item.unitPrice;
      return [
        item.brand,
        item.model,
        item.category,
        String(item.displayQty),
        String(item.stockQty),
        formatPdfCurrency(item.unitPrice, currency),
        formatPdfCurrency(dVal, currency),
        formatPdfCurrency(sVal, currency),
        formatPdfCurrency(dVal + sVal, currency),
      ];
    }),
    styles: {fontSize: 8.5, cellPadding: 5},
    headStyles: {fillColor: [11, 30, 64], textColor: 255, fontStyle: 'bold'},
    alternateRowStyles: {fillColor: [248, 250, 252]},
    columnStyles: {
      3: {halign: 'right'},
      4: {halign: 'right'},
      5: {halign: 'right'},
      6: {halign: 'right'},
      7: {halign: 'right'},
      8: {halign: 'right'},
    },
  });

  const suffix = categoryFilter === 'All' ? 'all' : categoryFilter.toLowerCase().replace(/\s+/g, '-');
  doc.save(`fc-home-center-inventory-${suffix}-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportMonthlySalesCSV(report: MonthlyReportSummary, currency: CurrencyCode): void {
  const headers = [
    'Date & Time',
    'Brand Name',
    'Model Name',
    'Category',
    'Source',
    'Qty Sold',
    `Unit Price (${currency})`,
    `Total Amount (${currency})`,
    'Recorded By',
  ];

  const rows = report.transactions.map((t) => [
    formatDateTime(t.timestamp),
    t.brand,
    t.model,
    t.category,
    t.source,
    t.qtySold,
    t.unitPrice.toFixed(2),
    t.totalAmount.toFixed(2),
    t.soldBy,
  ]);

  const summaryRows = [
    [],
    ['Monthly Report Summary', formatMonthLabel(report.monthKey)],
    ['Total Units Sold', report.totalUnitsSold],
    [`Total Revenue (${currency})`, report.totalRevenue.toFixed(2)],
    ['Total Transactions', report.transactionCount],
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ...summaryRows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csvLines}`], {type: 'text/csv;charset=utf-8;'});
  triggerBlobDownload(blob, `fc-home-center-sales-${report.monthKey}.csv`);
}

export function exportMonthlySalesPDF(report: MonthlyReportSummary, currency: CurrencyCode): void {
  const doc = new jsPDF({orientation: 'portrait', unit: 'pt', format: 'a4'});

  doc.setFillColor(11, 30, 64);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FC HOME CENTER — MONTHLY SALES REPORT', 40, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Reporting Period: ${formatMonthLabel(report.monthKey)}   |   Generated: ${new Date().toLocaleString('en-US')}`,
    40,
    50,
  );

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    `Gross Revenue: ${formatPdfCurrency(report.totalRevenue, currency)}   |   Units Sold: ${report.totalUnitsSold}   |   Transactions: ${report.transactionCount}`,
    40,
    92,
  );

  autoTable(doc, {
    startY: 108,
    head: [['Category', 'Units Sold', 'Revenue']],
    body: report.categoryBreakdown.map((c) => [
      c.category,
      String(c.unitsSold),
      formatPdfCurrency(c.revenue, currency),
    ]),
    styles: {fontSize: 9, cellPadding: 5},
    headStyles: {fillColor: [29, 78, 216], textColor: 255, fontStyle: 'bold'},
    columnStyles: {1: {halign: 'right'}, 2: {halign: 'right'}},
  });

  const finalY = (doc as unknown as {lastAutoTable?: {finalY?: number}}).lastAutoTable?.finalY ?? 180;

  autoTable(doc, {
    startY: finalY + 20,
    head: [['Date', 'Brand / Model', 'Category', 'Src', 'Qty', 'Total', 'Staff']],
    body: report.transactions.map((t) => [
      formatDateTime(t.timestamp),
      `${t.brand} ${t.model}`,
      t.category,
      t.source,
      String(t.qtySold),
      formatPdfCurrency(t.totalAmount, currency),
      t.soldBy,
    ]),
    styles: {fontSize: 8, cellPadding: 4},
    headStyles: {fillColor: [11, 30, 64], textColor: 255, fontStyle: 'bold'},
    alternateRowStyles: {fillColor: [248, 250, 252]},
    columnStyles: {4: {halign: 'right'}, 5: {halign: 'right'}},
  });

  doc.save(`fc-home-center-sales-${report.monthKey}.pdf`);
}
