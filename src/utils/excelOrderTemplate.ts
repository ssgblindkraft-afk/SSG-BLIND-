import ExcelJS from 'exceljs';
import { SHADE_CATALOG } from '../data/catalog';

function applyThinGridBorders(cell: ExcelJS.Cell, color = 'FF94A3B8') {
  cell.border = {
    top: { style: 'thin', color: { argb: color } },
    left: { style: 'thin', color: { argb: color } },
    bottom: { style: 'thin', color: { argb: color } },
    right: { style: 'thin', color: { argb: color } },
  };
}

export async function downloadDecoratedExcelTemplate(): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SSG Window Blinds';
  wb.created = new Date();

  const ws = wb.addWorksheet('Blind Order Sheet', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
    },
  });

  const colWidths = [19, 12, 12, 15, 10, 13, 17, 24, 18, 29, 25];
  ws.columns = colWidths.map((width) => ({ width }));

  // Row 1: Branded Header Banner
  ws.mergeCells('A1:K1');
  const titleRow = ws.getRow(1);
  titleRow.height = 34;
  const titleCell = ws.getCell('A1');
  titleCell.value = 'SSG WINDOW BLINDS — SATISFIES YOUR TASTE   |   BULK ORDER TEMPLATE';
  titleCell.font = { name: 'Calibri', size: 13.5, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  for (let c = 1; c <= 11; c += 1) {
    titleRow.getCell(c).border = {
      bottom: { style: 'thick', color: { argb: 'FF2563EB' } },
    };
  }

  // Row 2: Instructions Bar
  ws.mergeCells('A2:K2');
  const guideRow = ws.getRow(2);
  guideRow.height = 32;
  const guideCell = ws.getCell('A2');
  guideCell.value =
    'INSTRUCTIONS: Fill Shade Code, Width (6"–400"), Height (0"–400"), Unit (in/cm), Qty & Options starting at Row 7 (Rows 5–6 are examples—edit or clear them). Keep Row 4 headers intact, save file, and upload on Quick Order.';
  guideCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
  guideCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  guideCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  for (let c = 1; c <= 11; c += 1) {
    applyThinGridBorders(guideRow.getCell(c), 'FFBFDBFE');
  }

  // Row 3: Clean spacer
  ws.getRow(3).height = 8;

  // Row 4: Crisp Table Column Headers
  const headers = [
    'Shade Code *',
    'Width *',
    'Height *',
    'Unit (in/cm)',
    'Qty *',
    'Parts (1-4)',
    'Pelmet (Yes/No)',
    'Drive (Manual/Motorized)',
    'Side (Left/Right)',
    'Remote (none/single/dual/multi)',
    'Location / Room',
  ];
  const headerRow = ws.getRow(4);
  headerRow.height = 28;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  // Rows 5-6: Clear Example Rows
  const sampleData: Array<Array<string | number>> = [
    ['SSG-101', 48, 60, 'in', 2, 1, 'Yes', 'Manual', 'Right', 'none', 'Living Room (Example)'],
    ['SSG-8001', 150, 180, 'cm', 1, 2, 'Yes', 'Motorized', 'Left', 'single', 'Master Bedroom (Example)'],
  ];

  sampleData.forEach((vals, sIdx) => {
    const rNum = 5 + sIdx;
    const row = ws.getRow(rNum);
    row.height = 23;
    const bgHex = sIdx === 0 ? 'FFECFDF5' : 'FFFFFBEB';
    vals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: cIdx === 0,
        color: { argb: cIdx === 10 ? 'FF475569' : 'FF0F172A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: cIdx === 0 || cIdx === 10 ? 'left' : 'center',
        indent: cIdx === 0 || cIdx === 10 ? 1 : 0,
      };
      applyThinGridBorders(cell, 'FF94A3B8');
    });
  });

  // Rows 7-36: 30 Pre-formatted Entry Rows with Crisp Gridlines & Dropdowns
  const totalEntryEndRow = 36;
  for (let rNum = 7; rNum <= totalEntryEndRow; rNum += 1) {
    const row = ws.getRow(rNum);
    row.height = 22;
    const zebraFill = rNum % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF';
    for (let cIdx = 0; cIdx < 11; cIdx += 1) {
      const cell = row.getCell(cIdx + 1);
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraFill } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: cIdx === 0 || cIdx === 10 ? 'left' : 'center',
        indent: cIdx === 0 || cIdx === 10 ? 1 : 0,
      };
      if (cIdx === 1 || cIdx === 2) cell.numFmt = '0.##';
      if (cIdx === 4 || cIdx === 5) cell.numFmt = '0';
      applyThinGridBorders(cell, 'FFCBD5E1');
    }
  }

  // Add Excel Dropdown Data Validations across rows 5..36
  for (let rNum = 5; rNum <= totalEntryEndRow; rNum += 1) {
    ws.getCell(`D${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"in,cm"'],
    };
    ws.getCell(`F${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"1,2,3,4"'],
    };
    ws.getCell(`G${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Yes,No"'],
    };
    ws.getCell(`H${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Manual,Motorized"'],
    };
    ws.getCell(`I${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Left,Right"'],
    };
    ws.getCell(`J${rNum}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"none,single,dual,multi"'],
    };
  }

  // Row 37: Footer Summary Rule Bar
  ws.mergeCells('A37:K37');
  const footerRow = ws.getRow(37);
  footerRow.height = 24;
  const footerCell = ws.getCell('A37');
  footerCell.value =
    'SSG Window Blinds — Premium Blinds  |  Allowed Width: 6" to 400"  |  Allowed Height: 0" to 400"  |  Save this workbook & upload on Quick Order.';
  footerCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF334155' } };
  footerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  footerCell.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let c = 1; c <= 11; c += 1) {
    footerRow.getCell(c).border = {
      top: { style: 'medium', color: { argb: 'FF64748B' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
  }

  // Sheet 2: Quick Reference & Popular Shade Codes
  const guideSheet = wb.addWorksheet('Shade Guide & Rules', {
    views: [{ showGridLines: true }],
  });
  guideSheet.columns = [{ width: 24 }, { width: 28 }, { width: 22 }, { width: 32 }];

  guideSheet.mergeCells('A1:D1');
  const gTitle = guideSheet.getRow(1);
  gTitle.height = 30;
  gTitle.getCell(1).value = 'SSG WINDOW BLINDS — QUICK REFERENCE & SHADE CODES';
  gTitle.getCell(1).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  gTitle.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  gTitle.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const refHeaders = ['Blind Family', 'Shade Name / Collection', 'Sample Code', 'Default Pelmet / Notes'];
  const refHeaderRow = guideSheet.getRow(3);
  refHeaderRow.height = 24;
  refHeaders.forEach((h, i) => {
    const c = refHeaderRow.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinGridBorders(c, 'FF0F172A');
  });

  let refRowIdx = 4;
  const seen = new Set<string>();
  for (const prod of SHADE_CATALOG) {
    for (const mat of prod.materials.slice(0, 8)) {
      const key = `${prod.category}:${mat.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const r = guideSheet.getRow(refRowIdx);
      r.height = 20;
      const vals = [
        prod.category,
        `${mat.collection} — ${mat.name}`,
        mat.code,
        prod.category.includes('Roller') ? 'Pelmet Optional (Yes/No)' : 'Standard Pelmet Included',
      ];
      vals.forEach((v, cIdx) => {
        const cell = r.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Calibri', size: 10, bold: cIdx === 2, color: { argb: 'FF0F172A' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: refRowIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: cIdx === 2 ? 'center' : 'left',
          indent: cIdx === 2 ? 0 : 1,
        };
        applyThinGridBorders(cell, 'FFCBD5E1');
      });
      refRowIdx += 1;
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'SSG_Window_Blinds_Order_Template.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvOrderTemplate(): void {
  const rows = [
    ['SSG WINDOW BLINDS — SATISFIES YOUR TASTE | BULK ORDER CSV TEMPLATE'],
    ['INSTRUCTIONS: Fill Shade Code, Width, Height, Unit (in/cm), Qty & Options. Keep column headers on Row 3 intact.'],
    [''],
    [
      'Shade Code',
      'Width',
      'Height',
      'Unit (in/cm)',
      'Qty',
      'Parts (1-4)',
      'Pelmet (Yes/No)',
      'Drive (Manual/Motorized)',
      'Side (Left/Right)',
      'Remote (none/single/dual/multi)',
      'Location / Room',
    ],
    ['SSG-101', '48', '60', 'in', '2', '1', 'Yes', 'Manual', 'Right', 'none', 'Living Room'],
    ['SSG-8001', '150', '180', 'cm', '1', '2', 'Yes', 'Motorized', 'Left', 'single', 'Master Bedroom'],
  ];
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'SSG_Window_Blinds_Order_Template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
