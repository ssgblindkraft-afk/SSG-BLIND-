import type {
  CustomProductDefinition,
  DealerAccount,
  OrderRecord,
  TransportSettings,
} from '../types';

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerBlobDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Escapes CSV fields and neutralizes spreadsheet formula injection (=, +, -, @, tab, CR). */
function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportAdminBackupJson(params: {
  orders: OrderRecord[];
  dealers: DealerAccount[];
  customProducts: CustomProductDefinition[];
  transportSettings: TransportSettings;
}): void {
  const payload = {
    app: 'SSG Window Blinds',
    exportedAt: new Date().toISOString(),
    counts: {
      orders: params.orders.length,
      dealers: params.dealers.length,
      customProducts: params.customProducts.length,
    },
    orders: params.orders,
    dealers: params.dealers,
    customProducts: params.customProducts,
    transportSettings: params.transportSettings,
  };
  triggerBlobDownload(
    JSON.stringify(payload, null, 2),
    `SSG-Blinds-Backup-${dateStamp()}.json`,
    'application/json;charset=utf-8'
  );
}

export function exportOrdersCsv(orders: OrderRecord[]): void {
  const headers = [
    'Order Number',
    'PO Number',
    'Dealer Code',
    'Company',
    'Email',
    'Status',
    'Units',
    'Sq Ft',
    'Wholesale Total',
    'Additional Discount %',
    'Additional Discount Amount',
    'GST Total',
    'Grand Total',
    'Transport Charge',
    'Courier Override',
    'Dispatch Carrier',
    'Tracking Number',
    'Shipping Address',
    'Project Ref',
    'Created At',
    'Updated At',
  ];
  const rows = orders.map((o) =>
    [
      o.orderNumber,
      o.poNumber,
      o.dealerCode,
      o.dealerCompany,
      o.dealerEmail,
      o.status,
      o.totalUnits,
      typeof o.totalSqFt === 'number' ? o.totalSqFt.toFixed(2) : '',
      o.wholesaleTotal,
      o.additionalDiscountPercent ?? 0,
      o.additionalDiscountAmount ?? 0,
      o.gstTotal,
      o.grandTotal,
      o.transportCharge,
      o.manualCourierCharge ?? '',
      o.dispatchCarrier,
      o.trackingNumber,
      o.shippingAddress,
      o.projectRef,
      o.createdAt,
      o.updatedAt,
    ]
      .map(csvCell)
      .join(',')
  );
  const csv = [headers.map(csvCell).join(','), ...rows].join('\n');
  triggerBlobDownload(csv, `SSG-Orders-${dateStamp()}.csv`, 'text/csv;charset=utf-8');
}

export function exportDealersCsv(dealers: DealerAccount[]): void {
  const headers = [
    'Dealer Code',
    'Company Name',
    'Contact Name',
    'Email',
    'Phone',
    'Account Status',
    'Tier',
    'Discount %',
    'GST Slab',
    'Default Courier Charge',
    'Payment Terms',
    'GST / Trade License',
    'Shipping Address',
    'Created At',
    'Updated At',
  ];
  const rows = dealers.map((d) =>
    [
      d.dealerCode,
      d.companyName,
      d.contactName,
      d.email,
      d.phone,
      d.accountStatus,
      d.tier,
      d.discountPercent,
      d.gstSlab || 'auto',
      d.defaultCourierCharge ?? '',
      d.paymentTerms,
      d.tradeLicenseId,
      d.shippingAddress,
      d.createdAt,
      d.updatedAt,
    ]
      .map(csvCell)
      .join(',')
  );
  const csv = [headers.map(csvCell).join(','), ...rows].join('\n');
  triggerBlobDownload(csv, `SSG-Customers-${dateStamp()}.csv`, 'text/csv;charset=utf-8');
}
