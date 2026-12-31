import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { COMPANY_EMAIL, COMPANY_LOGO_URL, DEFAULT_TRANSPORT_SETTINGS } from '../data/catalog';
import {
  computeProformaBreakdown,
  expandProformaRows,
  formatChainSetShort,
  formatPiCustomSpecs,
  formatPiShadeName,
  formatPiShadeNo,
  getInitialBuyerDetails,
  isCustomizedBlindItem,
} from '../components/ProformaInvoiceSheet';
import { saveOrDownloadBlob } from './nativeFiles';
import type { PrintableOrderParams } from './printOrder';

function formatDateDdMmYyyy(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${dt.getFullYear()}`;
}

function pdfNum(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pdfRs(val: number): string {
  return `Rs. ${pdfNum(val)}`;
}

function pdfWholeRs(val: number): string {
  const safe = Number.isFinite(val) ? Math.round(val) : 0;
  return `Rs. ${safe.toLocaleString('en-IN')}`;
}

function sanitizeFileSlug(text: string): string {
  return text.replace(/[^a-zA-Z0-9._-]/g, '-');
}

async function fetchLogoPngDataUrl(): Promise<string | null> {
  try {
    const resp = await fetch(COMPANY_LOGO_URL);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        resolve(res.startsWith('data:image/') ? res : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadProformaPdf(params: PrintableOrderParams): Promise<void> {
  const {
    order,
    items,
    dealerCode,
    dealer,
    buyerOverride,
    transportSettings = DEFAULT_TRANSPORT_SETTINGS,
    dispatchLabel,
    notes,
  } = params;

  const buyer = buyerOverride ?? getInitialBuyerDetails(order, dealer);
  const breakdown = computeProformaBreakdown(
    order,
    items,
    buyer.address,
    transportSettings,
    dealer?.gstSlab,
    dealer?.defaultCourierCharge
  );
  const isCash9Only = breakdown.effectiveSlab === '9';
  const expandedRows = expandProformaRows(items);
  const totalTableQty =
    expandedRows.length > 0 ? expandedRows.reduce((s, r) => s + r.qty, 0) : breakdown.totalQty;
  const effectiveDispatch =
    dispatchLabel ||
    (order.trackingNumber
      ? `${order.dispatchCarrier || 'Freight'} - ${order.trackingNumber}`
      : order.dispatchCarrier || '-');
  const effectiveNotes = notes !== undefined ? notes : order.notes;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 8;
  const contentW = pageW - margin * 2; // 194mm
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Header Banner
  const headerH = 22;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, headerH, 'FD');

  const logoData = await fetchLogoPngDataUrl();
  if (logoData) {
    try {
      doc.addImage(logoData, 'PNG', margin + 3, y + 3, 16, 16);
    } catch {
      // Ignore logo render failure
    }
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SSG WINDOW BLINDS', pageW / 2, y + 7, { align: 'center' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text('PROFORMA INVOICE  |  Partner Gujarat  |  Satisfies Your Taste', pageW / 2, y + 12, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `SSG Blind Kraft Pvt. Ltd. · Koteshwar Gam, Motera, Gandhinagar · ${COMPANY_EMAIL} · ssgblindkraft.com`,
    pageW / 2,
    y + 17.5,
    { align: 'center' }
  );
  y += headerH + 2;

  // Buyer & Order Meta Split Box
  const leftW = contentW * 0.56;
  const rightW = contentW - leftW;
  const metaRowsLeft: Array<[string, string]> = [
    ['Company Name', buyer.companyName.toUpperCase() || '-'],
    ['Address', buyer.address.toUpperCase() || '-'],
    ['GST No.', buyer.gstNo.toUpperCase() || '-'],
    ['Contact Person', buyer.contactPerson || '-'],
    ['Contact No.', buyer.contactNo || '-'],
    ['Email', buyer.email || '-'],
  ];
  const metaRowsRight: Array<[string, string]> = [
    ['Company GST', '24ABOCS2966D1Z5'],
    ['Date', formatDateDdMmYyyy(order.createdAt)],
    ['P.I. No.', order.orderNumber],
    ['PO / Ref', `${order.poNumber || '-'}${dealerCode ? ` (${dealerCode})` : ''}`],
    ['Dispatch Via', effectiveDispatch || '-'],
    ['Dispatch From', 'Koteshwar Gam, Motera, Gandhinagar'],
  ];

  const metaStartY = y;
  doc.setFontSize(7);
  let ly = metaStartY;
  for (const [k, v] of metaRowsLeft) {
    const valLines = doc.splitTextToSize(String(v), leftW - 30);
    const rh = Math.max(5.2, valLines.length * 3.4 + 2);
    doc.setLineWidth(0.2);
    doc.rect(margin, ly, leftW, rh);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(k, margin + 2, ly + 3.6);
    doc.setFont('helvetica', 'normal');
    doc.text(valLines, margin + 28, ly + 3.6);
    ly += rh;
  }

  let ry = metaStartY;
  for (const [k, v] of metaRowsRight) {
    const valLines = doc.splitTextToSize(String(v), rightW - 28);
    const rh = Math.max(5.2, valLines.length * 3.4 + 2);
    doc.setLineWidth(0.2);
    doc.rect(margin + leftW, ry, rightW, rh);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(k, margin + leftW + 2, ry + 3.6);
    doc.setFont('helvetica', 'normal');
    doc.text(valLines, margin + leftW + 26, ry + 3.6);
    ry += rh;
  }
  const metaBottom = Math.max(ly, ry);
  doc.setLineWidth(0.4);
  doc.rect(margin, metaStartY, leftW, metaBottom - metaStartY);
  doc.rect(margin + leftW, metaStartY, rightW, metaBottom - metaStartY);
  y = metaBottom + 2;

  // Items Table
  const cols = [
    { key: 'sr', label: 'Sr', w: 8, align: 'center' as const },
    { key: 'desc', label: 'Description', w: 46, align: 'left' as const },
    { key: 'shade', label: 'Shade Name', w: 22, align: 'center' as const },
    { key: 'code', label: 'Shade No', w: 15, align: 'center' as const },
    { key: 'loc', label: 'Location', w: 17, align: 'center' as const },
    { key: 'ctrl', label: 'Ctrl', w: 10, align: 'center' as const },
    { key: 'qty', label: 'Qty', w: 9, align: 'center' as const },
    { key: 'wIn', label: 'W(in)', w: 12, align: 'center' as const },
    { key: 'hIn', label: 'H(in)', w: 12, align: 'center' as const },
    { key: 'sqft', label: 'Sq.Ft', w: 13, align: 'center' as const },
    { key: 'rate', label: 'Rate', w: 13, align: 'right' as const },
    { key: 'amt', label: 'Amount', w: 17, align: 'right' as const },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentW, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    let cx = margin;
    for (const c of cols) {
      if (cx > margin) doc.line(cx, y, cx, y + 7.5);
      const tx = c.align === 'center' ? cx + c.w / 2 : c.align === 'right' ? cx + c.w - 1.2 : cx + 1.2;
      doc.text(c.label, tx, y + 4.9, { align: c.align });
      cx += c.w;
    }
    y += 7.5;
  };

  drawTableHeader();

  expandedRows.forEach((row, idx) => {
    const isBlind = row.kind === 'blind' && Boolean(row.item);
    const item = row.item;
    const specLine = isBlind && item ? formatPiCustomSpecs(item) : '';
    const descFull = specLine ? `${row.description}\n${specLine}` : row.description;
    const shadeBase = isBlind && item ? formatPiShadeName(item) : '';
    const shadeFull =
      shadeBase && row.splitLabel
        ? `${shadeBase}\n${row.splitLabel}`
        : row.splitLabel || shadeBase || '';

    doc.setFontSize(6.3);
    const descLines = doc.splitTextToSize(descFull, cols[1].w - 2);
    const shadeLines = doc.splitTextToSize(shadeFull || '-', cols[2].w - 2);
    const maxLines = Math.max(1, descLines.length, shadeLines.length);
    const rowH = Math.max(6, maxLines * 2.9 + 2.4);

    if (y + rowH > pageH - margin - 6) {
      doc.addPage();
      y = margin;
      drawTableHeader();
    }

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.18);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, rowH, 'FD');
    } else {
      doc.rect(margin, y, contentW, rowH);
    }

    const cells: string[] = [
      String(idx + 1),
      '',
      '',
      isBlind && item && !isCustomizedBlindItem(item) ? formatPiShadeNo(item.materialCode) : '',
      isBlind && item ? (item.roomTag || '').toUpperCase() : '',
      isBlind && item ? formatChainSetShort(item, row.partIndex, row.isCombinedMultiPart) : '',
      String(row.qty),
      isBlind && item ? (row.displayWidthInches ?? item.widthInches).toFixed(2) : '',
      isBlind && item ? item.heightInches.toFixed(2) : '',
      isBlind && item ? (row.billableSqFt ?? Math.max(12, item.areaSqFt || 0)).toFixed(2) : '',
      Number(row.ratePerSqFt || 0).toFixed(2),
      pdfNum(row.lineAmount),
    ];

    let cx = margin;
    cols.forEach((c, ci) => {
      if (ci > 0) doc.line(cx, y, cx, y + rowH);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', ci === 1 || ci === 11 ? 'bold' : 'normal');
      if (ci === 1) {
        doc.text(descLines, cx + 1.2, y + 3.5);
      } else if (ci === 2) {
        doc.text(shadeLines, cx + c.w / 2, y + 3.5, { align: 'center' });
      } else {
        const tx = c.align === 'center' ? cx + c.w / 2 : c.align === 'right' ? cx + c.w - 1.2 : cx + 1.2;
        doc.text(cells[ci], tx, y + rowH / 2 + 1.1, { align: c.align });
      }
      cx += c.w;
    });
    y += rowH;
  });

  // Table Totals Strip
  ensureSpace(7);
  doc.setFillColor(226, 232, 240);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.28);
  doc.rect(margin, y, contentW, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  const qtyColX = margin + cols.slice(0, 6).reduce((s, c) => s + c.w, 0);
  const sqftColX = margin + cols.slice(0, 9).reduce((s, c) => s + c.w, 0);
  doc.text('TOTAL', qtyColX - 3, y + 4.3, { align: 'right' });
  doc.text(String(totalTableQty), qtyColX + cols[6].w / 2, y + 4.3, { align: 'center' });
  doc.text(breakdown.totalSqFt.toFixed(2), sqftColX + cols[9].w / 2, y + 4.3, { align: 'center' });
  doc.text(pdfRs(breakdown.subtotal), margin + contentW - 1.2, y + 4.3, { align: 'right' });
  y += 8.5;

  // Bank Details + Charges Split
  const chargeRows: Array<{ label: string; value: string; bold?: boolean; highlight?: boolean }> = [
    { label: 'Total Taxable', value: pdfRs(breakdown.subtotal), bold: true },
  ];
  if (breakdown.is50PctTrade) {
    chargeRows.push({
      label:
        breakdown.additionalDiscountAmount > 0 && breakdown.additionalDiscountPercent > 0
          ? `Discount (${breakdown.additionalDiscountPercent}%)`
          : 'Discount',
      value: breakdown.additionalDiscountAmount > 0 ? `-${pdfRs(breakdown.additionalDiscountAmount)}` : '-',
      highlight: breakdown.additionalDiscountAmount > 0,
    });
  } else {
    if (breakdown.discountLabel) {
      chargeRows.push({ label: 'Trade Discount', value: breakdown.discountLabel });
    }
    if (breakdown.additionalDiscountAmount > 0) {
      chargeRows.push({
        label: `Additional Discount (${breakdown.additionalDiscountPercent}%)`,
        value: `-${pdfRs(breakdown.additionalDiscountAmount)}`,
        highlight: true,
      });
    }
  }
  chargeRows.push({ label: breakdown.freightLabel, value: breakdown.freightDisplay.replace('₹', 'Rs. ') });
  if (!isCash9Only && breakdown.blind5Taxable > 0) {
    chargeRows.push({ label: 'Taxable Blind @5%', value: pdfRs(breakdown.blind5Taxable) });
  }
  if ((isCash9Only || breakdown.blind9Taxable > 0) && breakdown.blind9Taxable > 0) {
    chargeRows.push({ label: 'Taxable Cash @9%', value: pdfRs(breakdown.blind9Taxable) });
  }
  if (!isCash9Only && breakdown.blind18Taxable > 0) {
    chargeRows.push({ label: 'Taxable Blind @18%', value: pdfRs(breakdown.blind18Taxable) });
  }
  if (breakdown.accessoriesTaxable > 0) {
    chargeRows.push({ label: 'Taxable Accessories', value: pdfRs(breakdown.accessoriesTaxable) });
  }
  if (!isCash9Only && breakdown.gst5Amount > 0) {
    chargeRows.push({ label: 'GST (+) @ 5%', value: pdfRs(breakdown.gst5Amount) });
  }
  if ((isCash9Only || breakdown.gst9Amount > 0) && breakdown.gst9Amount > 0) {
    chargeRows.push({ label: 'GST (+) @ 9%', value: pdfRs(breakdown.gst9Amount) });
  }
  if (!isCash9Only && breakdown.gst18Amount > 0) {
    chargeRows.push({ label: 'GST (+) @ 18%', value: pdfRs(breakdown.gst18Amount) });
  }
  if (breakdown.shortAndExcess !== 0) {
    chargeRows.push({
      label: 'Short & Excess',
      value: `${breakdown.shortAndExcess > 0 ? '+' : '-'}${pdfRs(Math.abs(breakdown.shortAndExcess))}`,
    });
  }
  chargeRows.push({
    label: 'TOTAL PAYMENT TO BE PAID',
    value: pdfWholeRs(breakdown.grandTotal),
    bold: true,
    highlight: true,
  });

  const blockH = Math.max(42, chargeRows.length * 5.2 + 4);
  ensureSpace(blockH + 28);

  const bankStartY = y;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.rect(margin, bankStartY, leftW, blockH);
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, bankStartY, leftW, 6.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(15, 23, 42);
  doc.text('Payment should be payable to:', margin + 2.5, bankStartY + 4.2);

  doc.setFontSize(7.2);
  const bankDetails: Array<[string, string]> = [
    ['A/c Name', 'SSG BLIND KRAFT PVT LTD'],
    ['A/c No.', '062505500918'],
    ['IFSC Code', 'ICIC0000625'],
    ['Branch', 'NEW C. G. ROAD BRANCH'],
    ['Bank Name', 'ICICI BANK'],
  ];
  let by = bankStartY + 11.5;
  for (const [bk, bv] of bankDetails) {
    doc.setFont('helvetica', 'bold');
    doc.text(bk, margin + 2.5, by);
    doc.setFont('helvetica', bk === 'A/c No.' || bk === 'IFSC Code' || bk === 'A/c Name' ? 'bold' : 'normal');
    doc.text(bv, margin + 28, by);
    by += 5;
  }

  if (effectiveNotes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    const noteLines = doc.splitTextToSize(`Order Notes: ${effectiveNotes}`, leftW - 5);
    doc.text(noteLines, margin + 2.5, Math.min(bankStartY + blockH - 2, by + 2));
  }

  // Right Charges Box
  let cy = bankStartY;
  const rowStep = blockH / chargeRows.length;
  for (const cr of chargeRows) {
    const isGrand = cr.label === 'TOTAL PAYMENT TO BE PAID';
    if (isGrand) {
      doc.setFillColor(15, 23, 42);
      doc.rect(margin + leftW, cy, rightW, rowStep, 'FD');
      doc.setTextColor(255, 255, 255);
    } else if (cr.highlight) {
      doc.setFillColor(240, 253, 244);
      doc.rect(margin + leftW, cy, rightW, rowStep, 'FD');
      doc.setTextColor(21, 128, 61);
    } else {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.18);
      doc.rect(margin + leftW, cy, rightW, rowStep);
      doc.setTextColor(15, 23, 42);
    }
    doc.setFont('helvetica', cr.bold || isGrand ? 'bold' : 'normal');
    doc.setFontSize(isGrand ? 7.3 : 6.7);
    doc.text(cr.label, margin + leftW + 2, cy + rowStep / 2 + 1.1);
    doc.text(cr.value, margin + leftW + rightW - 2, cy + rowStep / 2 + 1.1, { align: 'right' });
    cy += rowStep;
  }
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.rect(margin + leftW, bankStartY, rightW, blockH);
  y = bankStartY + blockH + 2.5;

  // Terms & Conditions
  doc.setTextColor(15, 23, 42);
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentW, 5.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text('Terms & Conditions', margin + 2, y + 3.8);
  y += 5.5;

  const terms = [
    '1. The above mentioned price is ex-warehouse Koteshwar Gam, Motera, Gandhinagar.',
    '2. Report any discrepancies within 07 days of receiving material. Material cannot be taken back after 07 days.',
    '3. Freight will be charged extra.',
    isCash9Only
      ? '4. GST @9% Cash Billing applicable on this order.'
      : '4. GST extra: @5% on Wooden & Roller/Roman/Zebra up to Rs.2,380; @18% above Rs.2,380 and all motorized items.',
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  const termsStart = y;
  y += 3.6;
  for (const line of terms) {
    doc.text(line, margin + 2.2, y);
    y += 3.6;
  }
  doc.rect(margin, termsStart, contentW, y - termsStart + 0.8);
  y += 2.8;

  // Assembly Footer Strip
  ensureSpace(12);
  doc.setFillColor(203, 213, 225);
  doc.rect(margin, y, contentW, 5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.text('IN ASSEMBLY', pageW / 2, y + 3.4, { align: 'center' });
  y += 5;
  doc.rect(margin, y, contentW, 6);
  doc.line(margin + contentW / 3, y, margin + contentW / 3, y + 6);
  doc.line(margin + (contentW * 2) / 3, y, margin + (contentW * 2) / 3, y + 6);
  doc.text('1. ASSEMBLY DEPARTMENT', margin + 3, y + 4);
  doc.text('2. SALES DEPARTMENT', margin + contentW / 3 + 3, y + 4);
  doc.text('3. ACCOUNT DEPARTMENT', margin + (contentW * 2) / 3 + 3, y + 4);

  const filename = sanitizeFileSlug(`Proforma-${order.orderNumber}-PO-${order.poNumber || 'sheet'}.pdf`);
  const blob = doc.output('blob');
  await saveOrDownloadBlob(blob, filename, 'application/pdf', true);
}

export async function downloadProformaExcel(params: PrintableOrderParams): Promise<void> {
  const {
    order,
    items,
    dealerCode,
    dealer,
    buyerOverride,
    transportSettings = DEFAULT_TRANSPORT_SETTINGS,
    dispatchLabel,
    notes,
  } = params;

  const buyer = buyerOverride ?? getInitialBuyerDetails(order, dealer);
  const breakdown = computeProformaBreakdown(
    order,
    items,
    buyer.address,
    transportSettings,
    dealer?.gstSlab,
    dealer?.defaultCourierCharge
  );
  const isCash9Only = breakdown.effectiveSlab === '9';
  const expandedRows = expandProformaRows(items);
  const effectiveDispatch =
    dispatchLabel ||
    (order.trackingNumber
      ? `${order.dispatchCarrier || 'Freight'} - ${order.trackingNumber}`
      : order.dispatchCarrier || '');
  const effectiveNotes = notes !== undefined ? notes : order.notes;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'SSG Window Blinds — Partner Gujarat';
  wb.created = new Date();
  const ws = wb.addWorksheet('Proforma Invoice', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [
    { width: 6 },  // A Sr
    { width: 32 }, // B Description
    { width: 18 }, // C Shade Name
    { width: 13 }, // D Shade No
    { width: 15 }, // E Location
    { width: 10 }, // F Chain Set
    { width: 7 },  // G Qty
    { width: 10 }, // H Width (in)
    { width: 10 }, // I Height (in)
    { width: 11 }, // J Sq.Ft
    { width: 13 }, // K Rate
    { width: 15 }, // L Amount
  ];

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF334155' } },
    left: { style: 'thin', color: { argb: 'FF334155' } },
    bottom: { style: 'thin', color: { argb: 'FF334155' } },
    right: { style: 'thin', color: { argb: 'FF334155' } },
  };

  // Title banner
  ws.mergeCells('A1:L1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'SSG WINDOW BLINDS — PROFORMA INVOICE';
  titleCell.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:L2');
  const subCell = ws.getCell('A2');
  subCell.value = `Satisfies Your Taste · Partner Gujarat · SSG Blind Kraft Pvt. Ltd. · Koteshwar Gam, Motera, Gandhinagar · ${COMPANY_EMAIL}`;
  subCell.font = { bold: true, size: 9.5, color: { argb: 'FF1E3A8A' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 18;

  // Buyer & Order info rows (rows 4–9)
  const infoPairs: Array<[string, string, string, string]> = [
    ['Company Name', buyer.companyName.toUpperCase(), 'Company GST', '24ABOCS2966D1Z5'],
    ['Address', buyer.address.toUpperCase(), 'Date', formatDateDdMmYyyy(order.createdAt)],
    ['GST No.', buyer.gstNo.toUpperCase(), 'P.I. No.', order.orderNumber],
    ['Contact Person', buyer.contactPerson, 'PO / Ref', `${order.poNumber || ''}${dealerCode ? ` (${dealerCode})` : ''}`],
    ['Contact No.', buyer.contactNo, 'Dispatch Via', effectiveDispatch],
    ['Email', buyer.email, 'Dispatch From', 'Koteshwar Gam, Motera, Gandhinagar'],
  ];

  infoPairs.forEach(([lk, lv, rk, rv], i) => {
    const rNum = 4 + i;
    ws.mergeCells(`A${rNum}:B${rNum}`);
    ws.mergeCells(`C${rNum}:G${rNum}`);
    ws.mergeCells(`H${rNum}:I${rNum}`);
    ws.mergeCells(`J${rNum}:L${rNum}`);
    ws.getCell(`A${rNum}`).value = lk;
    ws.getCell(`A${rNum}`).font = { bold: true, size: 9.5 };
    ws.getCell(`A${rNum}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    ws.getCell(`C${rNum}`).value = lv;
    ws.getCell(`C${rNum}`).font = { size: 9.5 };
    ws.getCell(`H${rNum}`).value = rk;
    ws.getCell(`H${rNum}`).font = { bold: true, size: 9.5 };
    ws.getCell(`H${rNum}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    ws.getCell(`J${rNum}`).value = rv;
    ws.getCell(`J${rNum}`).font = { bold: rk === 'P.I. No.' || rk === 'Company GST', size: 9.5 };
    for (let c = 1; c <= 12; c++) {
      ws.getCell(rNum, c).border = thinBorder;
      ws.getCell(rNum, c).alignment = { vertical: 'middle', wrapText: true };
    }
    ws.getRow(rNum).height = 17;
  });

  // Table header (row 11)
  const headerRowNum = 11;
  const headers = [
    'S.No.',
    'Description of Goods',
    'Shade Name',
    'Shade No',
    'Location',
    'Chain Set',
    'Qty',
    'Width (in)',
    'Length (in)',
    'SQ.FT',
    'Rate / Unit',
    'Amount (INR)',
  ];
  const hRow = ws.getRow(headerRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });
  hRow.height = 24;

  // Data rows (with editable numeric values + live formulas!)
  const firstDataRow = headerRowNum + 1;
  expandedRows.forEach((row, idx) => {
    const rNum = firstDataRow + idx;
    const isBlind = row.kind === 'blind' && Boolean(row.item);
    const item = row.item;
    const specLine = isBlind && item ? formatPiCustomSpecs(item) : '';
    const descFull = specLine ? `${row.description}\n${specLine}` : row.description;
    const shadeBase = isBlind && item ? formatPiShadeName(item) : '';
    const shadeFull =
      shadeBase && row.splitLabel
        ? `${shadeBase}\n${row.splitLabel}`
        : row.splitLabel || shadeBase || '';

    const dataRow = ws.getRow(rNum);
    dataRow.getCell(1).value = idx + 1;
    dataRow.getCell(2).value = descFull;
    dataRow.getCell(3).value = shadeFull;
    dataRow.getCell(4).value =
      isBlind && item && !isCustomizedBlindItem(item) ? formatPiShadeNo(item.materialCode) : '';
    dataRow.getCell(5).value = isBlind && item ? (item.roomTag || '').toUpperCase() : '';
    dataRow.getCell(6).value =
      isBlind && item ? formatChainSetShort(item, row.partIndex, row.isCombinedMultiPart) : '';
    dataRow.getCell(7).value = Number(row.qty || 0);

    if (isBlind && item) {
      const wIn = Number((row.displayWidthInches ?? item.widthInches).toFixed(2));
      const hIn = Number(item.heightInches.toFixed(2));
      const sqFt = Number((row.billableSqFt ?? Math.max(12, item.areaSqFt || 0)).toFixed(2));
      dataRow.getCell(8).value = wIn;
      dataRow.getCell(9).value = hIn;
      dataRow.getCell(10).value = sqFt;
      dataRow.getCell(11).value = Number((row.ratePerSqFt || 0).toFixed(2));
      // Editable formula: Qty * Sq.Ft * Rate (recalculates instantly when edited!)
      dataRow.getCell(12).value = {
        formula: `ROUND(G${rNum}*J${rNum}*K${rNum},2)`,
        result: Number(row.lineAmount.toFixed(2)),
      };
    } else {
      dataRow.getCell(11).value = Number((row.ratePerSqFt || 0).toFixed(2));
      dataRow.getCell(12).value = {
        formula: `ROUND(G${rNum}*K${rNum},2)`,
        result: Number(row.lineAmount.toFixed(2)),
      };
    }

    for (let c = 1; c <= 12; c++) {
      const cell = dataRow.getCell(c);
      cell.border = thinBorder;
      cell.font = { size: 9.5, bold: c === 2 || c === 12 };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 2 ? 'left' : c === 11 || c === 12 ? 'right' : 'center',
        wrapText: c === 2 || c === 3,
      };
      if (c === 8 || c === 9 || c === 10 || c === 11 || c === 12) {
        cell.numFmt = '#,##0.00';
      }
    }
    dataRow.height = specLine ? 28 : 19;
  });

  const lastDataRow = Math.max(firstDataRow, firstDataRow + expandedRows.length - 1);
  const totalRowNum = lastDataRow + 1;
  const totalRow = ws.getRow(totalRowNum);
  totalRow.getCell(6).value = 'TOTAL';
  totalRow.getCell(7).value = {
    formula: `SUM(G${firstDataRow}:G${lastDataRow})`,
    result: expandedRows.reduce((s, r) => s + r.qty, 0),
  };
  totalRow.getCell(10).value = {
    formula: `ROUND(SUM(J${firstDataRow}:J${lastDataRow}),2)`,
    result: Number(breakdown.totalSqFt.toFixed(2)),
  };
  totalRow.getCell(12).value = {
    formula: `ROUND(SUM(L${firstDataRow}:L${lastDataRow}),2)`,
    result: Number(breakdown.subtotal.toFixed(2)),
  };
  for (let c = 1; c <= 12; c++) {
    const cell = totalRow.getCell(c);
    cell.border = thinBorder;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.font = { bold: true, size: 10 };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 12 ? 'right' : 'center',
    };
  }
  totalRow.getCell(10).numFmt = '#,##0.00';
  totalRow.getCell(12).numFmt = '#,##0.00';
  totalRow.height = 21;

  // Charges & Bank Details block
  let summaryRow = totalRowNum + 2;
  const bankStart = summaryRow;

  const summaryItems: Array<{ label: string; value: number | { formula: string; result: number }; isGrand?: boolean; negative?: boolean }> = [
    {
      label: 'Total Taxable',
      value: { formula: `L${totalRowNum}`, result: Number(breakdown.subtotal.toFixed(2)) },
    },
  ];
  if (breakdown.additionalDiscountAmount > 0) {
    summaryItems.push({
      label: `Discount (${breakdown.additionalDiscountPercent}%)`,
      value: -Number(breakdown.additionalDiscountAmount.toFixed(2)),
      negative: true,
    });
  }
  if (breakdown.freightAmount > 0) {
    summaryItems.push({
      label: breakdown.freightLabel,
      value: Number(breakdown.freightAmount.toFixed(2)),
    });
  } else {
    summaryItems.push({ label: breakdown.freightLabel, value: 0 });
  }
  if (!isCash9Only && breakdown.gst5Amount > 0) {
    summaryItems.push({ label: 'GST (+) @ 5%', value: Number(breakdown.gst5Amount.toFixed(2)) });
  }
  if ((isCash9Only || breakdown.gst9Amount > 0) && breakdown.gst9Amount > 0) {
    summaryItems.push({ label: 'GST (+) @ 9%', value: Number(breakdown.gst9Amount.toFixed(2)) });
  }
  if (!isCash9Only && breakdown.gst18Amount > 0) {
    summaryItems.push({ label: 'GST (+) @ 18%', value: Number(breakdown.gst18Amount.toFixed(2)) });
  }
  if (breakdown.shortAndExcess !== 0) {
    summaryItems.push({
      label: 'Short & Excess',
      value: Number(breakdown.shortAndExcess.toFixed(2)),
    });
  }

  const grandStart = summaryRow;
  const grandEnd = summaryRow + summaryItems.length - 1;
  summaryItems.push({
    label: 'TOTAL PAYMENT TO BE PAID',
    value: {
      formula: `ROUND(SUM(L${grandStart}:L${grandEnd}),0)`,
      result: Math.round(breakdown.grandTotal),
    },
    isGrand: true,
  });

  summaryItems.forEach((s) => {
    ws.mergeCells(`H${summaryRow}:K${summaryRow}`);
    const lc = ws.getCell(`H${summaryRow}`);
    const vc = ws.getCell(`L${summaryRow}`);
    lc.value = s.label;
    vc.value = s.value;
    vc.numFmt = '#,##0.00';
    for (let c = 8; c <= 12; c++) {
      ws.getCell(summaryRow, c).border = thinBorder;
    }
    if (s.isGrand) {
      lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      lc.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
      vc.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
    } else if (s.negative) {
      lc.font = { bold: true, size: 9.5, color: { argb: 'FF15803D' } };
      vc.font = { bold: true, size: 9.5, color: { argb: 'FF15803D' } };
    } else {
      lc.font = { bold: true, size: 9.5 };
      vc.font = { bold: true, size: 9.5 };
    }
    lc.alignment = { vertical: 'middle', horizontal: 'right' };
    vc.alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getRow(summaryRow).height = s.isGrand ? 22 : 18;
    summaryRow++;
  });

  // Bank Details on left side
  const bankLines = [
    ['Payment should be payable to:', ''],
    ['A/c Name', 'SSG BLIND KRAFT PVT LTD'],
    ['A/c No.', '062505500918'],
    ['IFSC Code', 'ICIC0000625'],
    ['Branch', 'NEW C. G. ROAD BRANCH'],
    ['Bank Name', 'ICICI BANK'],
    ['Order Notes', effectiveNotes || '—'],
  ];
  bankLines.forEach(([k, v], i) => {
    const rn = bankStart + i;
    if (i === 0) {
      ws.mergeCells(`A${rn}:F${rn}`);
      ws.getCell(`A${rn}`).value = k;
      ws.getCell(`A${rn}`).font = { bold: true, size: 9.5 };
      ws.getCell(`A${rn}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    } else {
      ws.mergeCells(`A${rn}:B${rn}`);
      ws.mergeCells(`C${rn}:F${rn}`);
      ws.getCell(`A${rn}`).value = k;
      ws.getCell(`A${rn}`).font = { bold: true, size: 9.5 };
      ws.getCell(`C${rn}`).value = v;
      ws.getCell(`C${rn}`).font = { bold: i <= 3, size: 9.5 };
    }
    for (let c = 1; c <= 6; c++) {
      ws.getCell(rn, c).border = thinBorder;
      ws.getCell(rn, c).alignment = { vertical: 'middle', wrapText: true };
    }
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = sanitizeFileSlug(`Proforma-${order.orderNumber}-PO-${order.poNumber || 'sheet'}.xlsx`);
  await saveOrDownloadBlob(
    blob,
    filename,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    true
  );
}
