import { COMPANY_EMAIL, COMPANY_LOGO_URL, DEFAULT_TRANSPORT_SETTINGS } from '../data/catalog';
import {
  type EditableBuyerDetails,
  computeProformaBreakdown,
  expandProformaRows,
  formatChainSetShort,
  formatPiCustomSpecs,
  formatPiShadeName,
  formatPiShadeNo,
  formatRatePerSqFt,
  getInitialBuyerDetails,
  isCustomizedBlindItem,
} from '../components/ProformaInvoiceSheet';
import type { DealerAccount, OrderItemRecord, OrderRecord, TransportSettings } from '../types';
import { formatCurrency, formatWholeCurrency, type AppLanguage } from './formatters';
import { hasNativeFilesPlugin, isNativeAndroid, printHtmlNatively, saveOrDownloadBlob } from './nativeFiles';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateDdMmYyyy(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function triggerOrderPrint(
  onBlocked?: () => void,
  options?: { buildHtml?: () => Promise<string>; jobName?: string }
) {
  if (isNativeAndroid()) {
    if (hasNativeFilesPlugin() && options?.buildHtml) {
      void options
        .buildHtml()
        .then((html) => printHtmlNatively(html, options.jobName || 'SSG Proforma Invoice', 'a4'))
        .catch(() => onBlocked?.());
      return;
    }
    onBlocked?.();
    return;
  }

  let triggered = false;
  const onBeforePrint = () => {
    triggered = true;
  };
  window.addEventListener('beforeprint', onBeforePrint, { once: true });

  const startedAt = Date.now();
  try {
    window.print();
  } catch {
    window.removeEventListener('beforeprint', onBeforePrint);
    onBlocked?.();
    return;
  }

  const elapsed = Date.now() - startedAt;
  if (elapsed >= 120) {
    triggered = true;
  }

  window.setTimeout(() => {
    window.removeEventListener('beforeprint', onBeforePrint);
    if (!triggered) {
      onBlocked?.();
    }
  }, 250);
}

let cachedLogoDataUrl: string | null = null;

async function getEmbeddedLogoSrc(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const resp = await fetch(COMPANY_LOGO_URL);
    if (!resp.ok) throw new Error('logo fetch failed');
    const blob = await resp.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl.startsWith('data:image/')) {
      cachedLogoDataUrl = dataUrl;
      return dataUrl;
    }
  } catch {
    // Fallback to origin URL if fetch fails
  }
  return `${window.location.origin}${COMPANY_LOGO_URL}`;
}

export interface PrintableOrderParams {
  order: OrderRecord;
  items: OrderItemRecord[];
  companyName: string;
  dealerCode: string;
  dealer?: DealerAccount | null;
  buyerOverride?: EditableBuyerDetails;
  transportSettings?: TransportSettings;
  lang: AppLanguage;
  dispatchLabel?: string;
  notes?: string;
}

export async function buildPrintableOrderHtml(params: PrintableOrderParams): Promise<string> {
  const {
    order,
    items,
    dealerCode,
    dealer,
    buyerOverride,
    transportSettings = DEFAULT_TRANSPORT_SETTINGS,
    lang,
    dispatchLabel,
    notes,
  } = params;
  const buyer = buyerOverride ?? getInitialBuyerDetails(order, dealer);
  const {
    totalQty,
    totalSqFt,
    blind5Taxable,
    blind9Taxable,
    blind18Taxable,
    accessoriesTaxable,
    gst5Amount,
    gst9Amount,
    gst18Amount,
    additionalDiscountPercent,
    additionalDiscountAmount,
    subtotal,
    shortAndExcess,
    grandTotal,
    freightLabel,
    freightDisplay,
    discountLabel,
    is50PctTrade,
    effectiveSlab,
  } = computeProformaBreakdown(
    order,
    items,
    buyer.address,
    transportSettings,
    dealer?.gstSlab,
    dealer?.defaultCourierCharge
  );
  const isCash9Only = effectiveSlab === '9';

  const buyerCompany = buyer.companyName.toUpperCase();
  const buyerAddress = buyer.address.toUpperCase();
  const buyerGst = buyer.gstNo.toUpperCase();
  const buyerContact = buyer.contactPerson;
  const buyerPhone = buyer.contactNo;
  const buyerEmail = buyer.email;

  const effectiveDispatch =
    dispatchLabel ||
    (order.trackingNumber
      ? `${order.dispatchCarrier || 'Freight'} · ${order.trackingNumber}`
      : order.dispatchCarrier || '');
  const effectiveNotes = notes !== undefined ? notes : order.notes;
  const logoSrc = await getEmbeddedLogoSrc();

  const expandedRows = expandProformaRows(items);
  const totalTableQty =
    expandedRows.length > 0 ? expandedRows.reduce((sum, r) => sum + r.qty, 0) : totalQty;
  const rowsHtml = expandedRows
    .map((row, idx) => {
      const { kind, description, item, qty, lineAmount, ratePerSqFt, splitLabel } = row;
      if (kind !== 'blind' || !item) {
        return `
        <tr>
          <td class="c mono">${idx + 1}</td>
          <td class="l bold">${escapeHtml(description)}</td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="c mono">${qty}</td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="r mono bold">${escapeHtml(formatRatePerSqFt(ratePerSqFt))}</td>
          <td class="r mono bold">${escapeHtml(formatCurrency(lineAmount))}</td>
        </tr>`;
      }
      const filteredSpecs = formatPiCustomSpecs(item);
      const customNote = filteredSpecs
        ? `<div style="font-size:9.5px;font-weight:700;color:#000;margin-top:2px;">${escapeHtml(
            filteredSpecs
          )}</div>`
        : '';
      const shadeName = formatPiShadeName(item);
      const shadeNameHtml =
        shadeName && splitLabel
          ? `<div>${escapeHtml(shadeName)}</div><div style="font-size:9px;font-weight:700;color:#000;margin-top:2px;white-space:nowrap;">${escapeHtml(splitLabel)}</div>`
          : splitLabel
            ? `<div class="bold" style="white-space:nowrap;">${escapeHtml(splitLabel)}</div>`
            : escapeHtml(shadeName);
      return `
        <tr>
          <td class="c mono">${idx + 1}</td>
          <td class="l bold">
            <div>${escapeHtml(description)}</div>
            ${customNote}
          </td>
          <td class="c">${shadeNameHtml}</td>
          <td class="c mono bold" style="white-space:nowrap;">${escapeHtml(isCustomizedBlindItem(item) ? '' : formatPiShadeNo(item.materialCode))}</td>
          <td class="c">${escapeHtml((item.roomTag || '').toUpperCase())}</td>
          <td class="c bold" style="white-space:nowrap;">${escapeHtml(formatChainSetShort(item, row.partIndex, row.isCombinedMultiPart))}</td>
          <td class="c mono">${qty}</td>
          <td class="c mono bold">${escapeHtml((row.displayWidthInches ?? item.widthInches).toFixed(2))}</td>
          <td class="c mono bold">${escapeHtml(item.heightInches.toFixed(2))}</td>
          <td class="c mono bold">${escapeHtml((row.billableSqFt ?? Math.max(12, item.areaSqFt || 0)).toFixed(2))}</td>
          <td class="r mono bold">${escapeHtml(formatRatePerSqFt(ratePerSqFt))}</td>
          <td class="r mono bold">${escapeHtml(formatCurrency(lineAmount))}</td>
        </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="${lang === 'gu' ? 'gu-IN' : 'en-IN'}">
<head>
  <meta charset="UTF-8" />
  <title>Proforma Invoice - ${escapeHtml(order.orderNumber)}</title>
  <style>
    @page { margin: 10mm; size: A4 portrait; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 0; padding: 18px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .toolbar { max-width: 820px; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { padding: 8px 14px; font-size: 13px; font-weight: 700; background: #11161D; color: #fff; border: none; border-radius: 6px; cursor: pointer; }
    .sheet { max-width: 820px; margin: 0 auto; border: 1.5px solid #000; font-size: 11px; font-weight: 700; line-height: 1.3; }
    .row { display: flex; width: 100%; }
    .bb { border-bottom: 1px solid #000; }
    .bb2 { border-bottom: 1.5px solid #000; }
    .br { border-right: 1px solid #000; }
    .p1 { padding: 4px 7px; }
    .bold { font-weight: 700; }
    .semi { font-weight: 700; }
    .mono { font-family: Arial, Helvetica, sans-serif; font-weight: 700; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .l { text-align: left; }
    .r { text-align: right; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; font-weight: 700; }
    th, td { border-right: 1px solid #000; border-bottom: 1px solid #000; padding: 5px 4px; font-weight: 700; }
    th:last-child, td:last-child { border-right: none; }
    tr.tot td { border-bottom: none; }
    @media print {
      .toolbar { display: none !important; }
      body { padding: 0; }
      .sheet { max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <!-- Top Header -->
    <div class="row bb2">
      <div class="br c" style="width:16%;padding:6px;display:flex;align-items:center;justify-content:center;background:#fff;">
        <img src="${escapeHtml(logoSrc)}" alt="SSG Window Blinds Logo" style="height:60px;width:60px;object-fit:contain;background:#fff;border-radius:4px;padding:4px;" />
      </div>
      <div style="width:84%;padding:8px 12px;text-align:center;">
        <div style="font-size:20px;font-weight:700;letter-spacing:0.03em;">SSG BLIND KRAFT PVT LTD</div>
        <div style="font-size:11px;font-weight:700;margin-top:2px;">73/74 Near Thakor Vas, Koteshwar Gam, Motera, Gandhinagar, Gujarat 380005</div>
        <div style="font-size:11px;font-weight:700;margin-top:2px;">Mob. :91-9724040908 &nbsp;&nbsp;&nbsp; Email Id : ${escapeHtml(COMPANY_EMAIL)}</div>
      </div>
    </div>

    <!-- Title -->
    <div class="c bb2" style="padding:5px;font-size:14px;font-weight:700;text-decoration:underline;">
      Proforma Invoice
    </div>

    <!-- Buyer & Meta -->
    <div class="row bb2">
      <div class="br" style="width:58%;">
        <div class="p1 c bold bb" style="font-size:12px;">Buyer's Details</div>
        <div class="p1 bold bb" style="font-size:12px;">${escapeHtml(buyerCompany || '—')}</div>
        <div class="p1 semi bb" style="min-height:24px;">${escapeHtml(buyerAddress || '—')}</div>
        <div class="row bb"><div class="p1 bold br" style="width:34%;">GST No.</div><div class="p1 mono semi" style="width:66%;">${escapeHtml(buyerGst || '—')}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:34%;">Contact Person</div><div class="p1" style="width:66%;">${escapeHtml(buyerContact || '—')}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:34%;">Contact No.</div><div class="p1 mono" style="width:66%;">${escapeHtml(buyerPhone || '—')}</div></div>
        <div class="row"><div class="p1 bold br" style="width:34%;">Email Id :-</div><div class="p1" style="width:66%;word-break:break-all;">${escapeHtml(buyerEmail || '—')}</div></div>
      </div>
      <div style="width:42%;">
        <div class="row bb"><div class="p1 bold br" style="width:45%;">GST No. :</div><div class="p1 mono bold" style="width:55%;">24ABOCS2966D1Z5</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:45%;">Date :</div><div class="p1 mono semi" style="width:55%;">${escapeHtml(formatDateDdMmYyyy(order.createdAt))}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:45%;">P.I No. :</div><div class="p1 mono bold" style="width:55%;">${escapeHtml(order.orderNumber)}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:45%;">PO / Ref :</div><div class="p1 mono" style="width:55%;">${escapeHtml(order.poNumber)}${dealerCode ? ` (${escapeHtml(dealerCode)})` : ''}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:45%;">Dispatch via :</div><div class="p1" style="width:55%;">${escapeHtml(effectiveDispatch || '—')}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:45%;">Dispatch From:</div><div class="p1" style="width:55%;">Koteshwar Gam, Motera, Gandhinagar</div></div>
        <div class="row"><div class="p1 bold br" style="width:45%;">Order confirm date</div><div class="p1 mono" style="width:55%;">${escapeHtml(formatDateDdMmYyyy(order.estimatedDispatchDate || order.requestedDeliveryDate || order.createdAt))}</div></div>
      </div>
    </div>

    <!-- Items Table -->
    <div class="bb2">
      <table>
        <thead>
          <tr>
            <th rowspan="2" style="width:28px;">S.<br/>No.</th>
            <th rowspan="2">Description of Goods</th>
            <th rowspan="2">Shade Name</th>
            <th rowspan="2">Shade No</th>
            <th rowspan="2">LOCATION</th>
            <th rowspan="2" style="width:36px;">Chain Set</th>
            <th rowspan="2" style="width:30px;">Qty</th>
            <th colspan="3">Size</th>
            <th rowspan="2" style="width:56px;">Price per SQ.Ft.</th>
            <th rowspan="2" style="width:74px;">Amount</th>
          </tr>
          <tr>
            <th style="width:48px;">Width<br/>(Inch)</th>
            <th style="width:48px;">Length<br/>(Inch)</th>
            <th style="width:46px;">SQ.FT</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="tot bold">
            <td colspan="6"></td>
            <td class="c mono">${escapeHtml(totalTableQty)}</td>
            <td colspan="2"></td>
            <td class="c mono bold">${escapeHtml(totalSqFt.toFixed(2))}</td>
            <td></td>
            <td></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Bank Details & Charges -->
    <div class="row bb2">
      <div class="br" style="width:58%;display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div class="p1 bold bb">Payment should be payable to :-</div>
          <div style="padding:8px;">
            <div class="row" style="margin-bottom:3px;"><div class="bold" style="width:34%;">A/c Name</div><div class="bold" style="width:66%;">SSG BLIND KRAFT PVT LTD</div></div>
            <div class="row" style="margin-bottom:3px;"><div class="bold" style="width:34%;">A/c No.</div><div class="mono bold" style="width:66%;">062505500918</div></div>
            <div class="row" style="margin-bottom:3px;"><div class="bold" style="width:34%;">IFSC Code</div><div class="mono bold" style="width:66%;">ICIC0000625</div></div>
            <div class="row" style="margin-bottom:3px;"><div class="bold" style="width:34%;">Branch</div><div class="semi" style="width:66%;">NEW C. G. ROAD BRANCH</div></div>
            <div class="row"><div class="bold" style="width:34%;">Bank Name</div><div class="semi" style="width:66%;">ICICI BANK</div></div>
          </div>
        </div>
        <div class="p1" style="border-top:1px solid #000;display:flex;justify-content:space-between;">
          <span class="bold">Order Notes:</span>
          <span class="mono semi">${effectiveNotes ? escapeHtml(effectiveNotes) : '—'}</span>
        </div>
      </div>

      <div style="width:42%;font-size:10.5px;">
        <div class="row bb"><div class="p1 bold r br" style="width:66%;">Total</div><div class="p1 mono bold r" style="width:34%;">${escapeHtml(formatCurrency(subtotal))}</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:66%;">PELMET CHARGE-@ 60 per Sq.ft</div><div class="p1 mono bold r" style="width:34%;">${items.some((i) => i.withPelmet) ? 'Incl.' : '—'}</div></div>
        ${
          is50PctTrade
            ? `<div class="row bb"${additionalDiscountAmount > 0 ? ' style="background:#F0FDF4;"' : ''}><div class="p1 bold br" style="width:66%;${additionalDiscountAmount > 0 ? 'color:#15803D;' : ''}">${additionalDiscountAmount > 0 && additionalDiscountPercent > 0 ? `DISCOUNT (${additionalDiscountPercent}%)` : 'DISCOUNT'}</div><div class="p1 mono bold r" style="width:34%;${additionalDiscountAmount > 0 ? 'color:#15803D;' : ''}">${additionalDiscountAmount > 0 ? `-${escapeHtml(formatCurrency(additionalDiscountAmount))}` : '—'}</div></div>`
            : `<div class="row bb"><div class="p1 bold br" style="width:66%;">SAMPLE / TRADE DISCOUNT</div><div class="p1 mono bold r" style="width:34%;">${escapeHtml(discountLabel || '—')}</div></div>
        ${additionalDiscountAmount > 0 ? `<div class="row bb" style="background:#F0FDF4;"><div class="p1 bold br" style="width:66%;color:#15803D;">ADDITIONAL QUOTATION DISCOUNT (${additionalDiscountPercent}%)</div><div class="p1 mono bold r" style="width:34%;color:#15803D;">-${escapeHtml(formatCurrency(additionalDiscountAmount))}</div></div>` : ''}`
        }
        <div class="row bb"><div class="p1 bold br" style="width:66%;">Measurements/ inst charge</div><div class="p1 mono bold r" style="width:34%;">—</div></div>
        <div class="row bb"><div class="p1 bold br" style="width:66%;">${escapeHtml(freightLabel)}</div><div class="p1 mono bold r" style="width:34%;">${escapeHtml(freightDisplay)}</div></div>
        ${!isCash9Only ? `<div class="row bb"><div class="p1 bold br" style="width:66%;">Assessable Value (Blind) 5%</div><div class="p1 mono bold r" style="width:34%;">${blind5Taxable > 0 ? escapeHtml(formatCurrency(blind5Taxable)) : '—'}</div></div>` : ''}
        ${isCash9Only || blind9Taxable > 0 ? `<div class="row bb"><div class="p1 bold br" style="width:66%;">Assessable Value (Cash Billing) 9%</div><div class="p1 mono bold r" style="width:34%;">${blind9Taxable > 0 ? escapeHtml(formatCurrency(blind9Taxable)) : '—'}</div></div>` : ''}
        ${!isCash9Only ? `<div class="row bb"><div class="p1 bold br" style="width:66%;">Assessable Value (Blind) 18%</div><div class="p1 mono bold r" style="width:34%;">${blind18Taxable > 0 ? escapeHtml(formatCurrency(blind18Taxable)) : '—'}</div></div>` : ''}
        ${!isCash9Only || accessoriesTaxable > 0 ? `<div class="row bb"><div class="p1 bold br" style="width:66%;">Assessable Value Accessories</div><div class="p1 mono bold r" style="width:34%;">${accessoriesTaxable > 0 ? escapeHtml(formatCurrency(accessoriesTaxable)) : '—'}</div></div>` : ''}
        ${!isCash9Only ? `<div class="row bb">
          <div class="p1 bold br" style="width:32%;">GST</div>
          <div class="p1 c br" style="width:17%;">(+) @</div>
          <div class="p1 c mono br" style="width:17%;">5%</div>
          <div class="p1 mono bold r" style="width:34%;">${gst5Amount > 0 ? escapeHtml(formatCurrency(gst5Amount)) : '—'}</div>
        </div>` : ''}
        ${isCash9Only || gst9Amount > 0 ? `<div class="row bb"><div class="p1 bold br" style="width:32%;">GST</div><div class="p1 c br" style="width:17%;">(+) @</div><div class="p1 c mono br" style="width:17%;">9%</div><div class="p1 mono bold r" style="width:34%;">${gst9Amount > 0 ? escapeHtml(formatCurrency(gst9Amount)) : '—'}</div></div>` : ''}
        ${!isCash9Only ? `<div class="row bb">
          <div class="p1 bold br" style="width:32%;">GST</div>
          <div class="p1 c br" style="width:17%;">(+) @</div>
          <div class="p1 c mono br" style="width:17%;">18%</div>
          <div class="p1 mono bold r" style="width:34%;">${gst18Amount > 0 ? escapeHtml(formatCurrency(gst18Amount)) : '—'}</div>
        </div>` : ''}
        <div class="row bb">
          <div class="p1 bold br" style="width:66%;">Short &amp; Excess</div>
          <div class="p1 mono bold r" style="width:34%;">${shortAndExcess > 0 ? `+${escapeHtml(formatCurrency(shortAndExcess))}` : shortAndExcess < 0 ? `-${escapeHtml(formatCurrency(Math.abs(shortAndExcess)))}` : '—'}</div>
        </div>
        <div class="row">
          <div class="p1 bold br" style="width:66%;font-size:11.5px;">Total Payment to be Paid</div>
          <div class="p1 mono bold r" style="width:34%;font-size:11.5px;">${escapeHtml(formatWholeCurrency(grandTotal))}</div>
        </div>
      </div>
    </div>

    <!-- Terms & Conditions -->
    <div class="bb2" style="font-size:10px;">
      <div class="p1 bold bb">Terms &amp; Conditions</div>
      <div class="row bb"><div class="p1 bold c br" style="width:5%;">1</div><div class="p1 semi" style="width:95%;">The above mentioned price is ex-warehouse Koteshwar Gam, Motera, Gandhinagar</div></div>
      <div class="row bb"><div class="p1 bold c br" style="width:5%;">2</div><div class="p1 semi" style="width:95%;">In case of any discrepancies, please inform us within (07) days upon receiving the material. Material will not be taken back in any condition if it crosses seven (07) days.</div></div>
      <div class="row bb"><div class="p1 bold c br" style="width:5%;">3</div><div class="p1 semi" style="width:95%;">Freight will be charged extra</div></div>
      <div class="row">
        <div class="p1 bold c br" style="width:5%;">4</div>
        <div class="p1 semi" style="width:95%;">
          <div>GST will be charged extra :-</div>
          ${isCash9Only
            ? '<div>a) @9% Cash Billing GST applicable on this order.</div>'
            : '<div>a) @5% on Wooden blinds and Roller/Roman/Zebra blinds up to ₹2,380.</div><div>b) @18% on Roller/Roman/Zebra blinds (₹2,381 to ₹50,000) and all motorized components.</div>'}
        </div>
      </div>
    </div>

    <!-- Plant Strip -->
    <div>
      <div class="c bold bb" style="background:#CBD5E1;padding:4px;letter-spacing:0.04em;">IN ASSEMBLY</div>
      <div class="row bb bold">
        <div class="p1 br" style="width:33.3%;">DATE :</div>
        <div class="p1 br" style="width:33.3%;">TIME :</div>
        <div class="p1" style="width:33.4%;">CHECKED BY :</div>
      </div>
      <div class="row bb bold" style="font-size:10px;">
        <div class="p1 br" style="width:33.3%;padding:7px;">1. ASSEMBLY DEPARTMENT</div>
        <div class="p1 br" style="width:33.3%;padding:7px;">2. SALES DEPARTMENT</div>
        <div class="p1" style="width:33.4%;padding:7px;">3. ACCOUNT DEPARTMENT</div>
      </div>
      <div class="p1 r mono bold" style="font-size:14px;color:#DC2626;">${escapeHtml(order.orderNumber)}</div>
    </div>
  </div>
</body>
</html>`;

  return html;
}

export async function downloadPrintableOrderHtml(params: PrintableOrderParams): Promise<void> {
  const html = await buildPrintableOrderHtml(params);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const filename = `Proforma-${params.order.orderNumber}-PO-${params.order.poNumber || 'sheet'}.html`.replace(
    /[^a-zA-Z0-9._-]/g,
    '-'
  );
  await saveOrDownloadBlob(blob, filename, 'text/html;charset=utf-8', true);
}
