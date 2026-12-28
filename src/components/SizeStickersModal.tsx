import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  FileText,
  LayoutGrid,
  Printer,
  Scissors,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { COMPANY_LOGO_URL } from '../data/catalog';
import type { OrderItemRecord, OrderRecord } from '../types';
import {
  GRID_COLS,
  GRID_ROWS,
  LEGAL_HEIGHT_MM,
  LEGAL_WIDTH_MM,
  SHEET_GRID_HEIGHT_MM,
  SHEET_GRID_WIDTH_MM,
  SIDE_MARGIN_MM,
  SLOTS_PER_SHEET,
  STICKER_HEIGHT_MM,
  STICKER_WIDTH_MM,
  type StickerPrintTemplate,
  buildStickersFromOrder,
  downloadStickersLegalPdf,
  generateStickersHtml,
  getEmbeddedLogoSrc,
  printStickersHtmlInIframe,
} from '../utils/printStickers';

interface SizeStickersModalProps {
  order: OrderRecord;
  items: OrderItemRecord[];
  onClose: () => void;
}

export function SizeStickersModal({ order, items, onClose }: SizeStickersModalProps) {
  const [template, setTemplate] = useState<StickerPrintTemplate>('fill_only');
  const [previewAsInkOnly, setPreviewAsInkOnly] = useState<boolean>(false);
  const [startSlot, setStartSlot] = useState<number>(1);
  const [showCutBorders, setShowCutBorders] = useState<boolean>(false);
  const [viewTab, setViewTab] = useState<'sheet' | 'cards'>('sheet');
  const [printing, setPrinting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printErrorNotice, setPrintErrorNotice] = useState(false);

  // Clean out all legacy saved sticker page/calibration keys
  useEffect(() => {
    try {
      [
        'ssg_sticker_printer_page_v1',
        'ssg_sticker_printer_page_v2',
        'ssg_sticker_sheet_align_v1',
        'ssg_sticker_cell_w_v2',
        'ssg_sticker_cell_h_v2',
        'ssg_sticker_offset_x',
        'ssg_sticker_offset_y',
        'ssg_sticker_col2_x_v1',
        'ssg_sticker_col2_x_v2',
      ].forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);

  const stickers = useMemo(() => buildStickersFromOrder(order, items), [order, items]);

  const sheetBreakdown = useMemo(() => {
    const safeStart = Math.max(1, Math.min(SLOTS_PER_SHEET, startSlot));
    const slotsAvailableSheet1 = SLOTS_PER_SHEET - (safeStart - 1);
    const printedOnSheet1 = Math.min(stickers.length, slotsAvailableSheet1);
    const remainingForNextSheets = Math.max(0, stickers.length - printedOnSheet1);
    const totalSheets = 1 + Math.ceil(remainingForNextSheets / SLOTS_PER_SHEET);
    const skippedOnSheet1 = safeStart - 1;

    return {
      safeStart,
      printedOnSheet1,
      skippedOnSheet1,
      totalSheets,
    };
  }, [stickers.length, startSlot]);

  async function handlePrintLegal() {
    setPrintErrorNotice(false);
    setPrinting(true);
    try {
      const logoSrc = await getEmbeddedLogoSrc();
      const html = generateStickersHtml({
        order,
        stickers,
        logoSrc,
        template,
        startSlot,
        showCutBorders,
      });
      await printStickersHtmlInIframe(html, `SSG Stickers ${order.orderNumber}`);
    } catch {
      setPrintErrorNotice(true);
    } finally {
      setPrinting(false);
    }
  }

  async function handleDownloadPdf() {
    setDownloadingPdf(true);
    setPrintErrorNotice(false);
    try {
      await downloadStickersLegalPdf({
        order,
        items,
        template,
        startSlot,
        showCutBorders,
      });
    } catch {
      setPrintErrorNotice(true);
    } finally {
      setDownloadingPdf(false);
    }
  }

  const rowPresets = Array.from({ length: GRID_ROWS }, (_, rIdx) => ({
    label: `R${rIdx + 1}`,
    slot: rIdx * GRID_COLS + 1,
  }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#11161D]/65 backdrop-blur-[2px]">
      <div className="w-full max-w-5xl max-h-[94vh] bg-white border border-[#E2E5E9] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E5E9] flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#11161D] text-white flex items-center justify-center shrink-0">
              <Tag className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[#11161D]">Blind Size Stickers</h3>
                <span className="px-2 py-0.5 text-xs font-mono font-semibold bg-[#E2E8F0] text-[#334155] rounded-full">
                  {stickers.length} {stickers.length === 1 ? 'Sticker' : 'Stickers'}
                </span>
                <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-[#FEF3C7] text-[#92400E] rounded-full border border-[#FCD34D]">
                  Print Paper: LEGAL (8.5&quot; × 14&quot;)
                </span>
              </div>
              <p className="text-xs text-[#64748B]">
                P.I: <span className="font-mono font-semibold text-[#11161D]">{order.orderNumber}</span> · PO: {order.poNumber}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={printing}
              onClick={handlePrintLegal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printing ? 'Preparing...' : 'Print Stickers (Legal)'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#11161D] hover:bg-[#1E2631] disabled:opacity-60 rounded-lg transition-colors cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download Legal PDF'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#64748B] hover:text-[#11161D] rounded-lg hover:bg-[#E2E8F0] cursor-pointer ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Exact Print Instruction Banner */}
        <div className="px-5 py-2 bg-[#FFFBEB] border-b border-[#FDE68A] text-xs text-[#78350F] flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Print Setting (Exact):</strong> Paper Size = <strong>Legal (8.5&quot;×14&quot;)</strong> · Scale = <strong>100% (Actual Size)</strong> · Margins = <strong>None</strong> · Manual Tray Stopper = <strong>Center (15 cm sheet)</strong>
          </span>
          <span className="font-mono text-[11px] font-bold text-[#92400E] bg-white border border-[#FCD34D] px-2 py-0.5 rounded">
            Top/Bottom: 0mm · L/R: {SIDE_MARGIN_MM}mm
          </span>
        </div>

        {/* Sticker Mode Bar */}
        <div className="px-5 py-2.5 bg-white border-b border-[#E2E5E9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#11161D] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span>Print Type:</span>
            </span>

            <div className="inline-flex rounded-lg p-0.5 bg-[#F1F5F9] border border-[#CBD5E1] text-xs font-semibold">
              <button
                type="button"
                onClick={() => setTemplate('fill_only')}
                className={`px-3 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                  template === 'fill_only'
                    ? 'bg-[#1D4ED8] text-white shadow-xs font-bold'
                    : 'text-[#475569] hover:text-[#11161D]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Pre-Printed (Fill Blanks Only)</span>
              </button>

              <button
                type="button"
                onClick={() => setTemplate('full')}
                className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                  template === 'full'
                    ? 'bg-[#11161D] text-white shadow-xs font-bold'
                    : 'text-[#475569] hover:text-[#11161D]'
                }`}
              >
                Full Sticker (Logo + Details)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {template === 'fill_only' && (
              <button
                type="button"
                onClick={() => setPreviewAsInkOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                  previewAsInkOnly
                    ? 'bg-[#EFF6FF] border-[#3B82F6] text-[#1D4ED8] font-bold'
                    : 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{previewAsInkOnly ? 'Ink Only View' : 'Ghost Paper View'}</span>
              </button>
            )}
            <span className="font-mono text-[11px] bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] px-2.5 py-1 rounded-md">
              Sheet: 15×30 cm ({SHEET_GRID_WIDTH_MM}×{SHEET_GRID_HEIGHT_MM} mm)
            </span>
          </div>
        </div>

        {printErrorNotice && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-center justify-between gap-2">
            <span>
              Browser blocked direct print. Click <strong>Download Legal PDF</strong> and print at <strong>Legal · Scale 100%</strong>.
            </span>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-2.5 py-1 font-semibold bg-white border border-[#F59E0B] rounded text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer whitespace-nowrap"
            >
              Download Legal PDF
            </button>
          </div>
        )}

        {/* Slot Controls Bar */}
        <div className="px-5 py-3 bg-[#FAFBFD] border-b border-[#E2E5E9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#11161D]">Start Slot:</span>
            <div className="inline-flex items-center border border-[#CBD5E1] rounded-lg bg-white overflow-hidden shadow-xs">
              <button
                type="button"
                disabled={startSlot <= 1}
                onClick={() => setStartSlot((s) => Math.max(1, s - 1))}
                className="px-2.5 py-1 text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30 cursor-pointer"
              >
                -
              </button>
              <span className="px-3 py-1 text-xs font-mono font-bold text-[#1D4ED8] bg-[#EFF6FF] border-x border-[#CBD5E1] min-w-[70px] text-center">
                Slot #{sheetBreakdown.safeStart}
              </span>
              <button
                type="button"
                disabled={startSlot >= SLOTS_PER_SHEET}
                onClick={() => setStartSlot((s) => Math.min(SLOTS_PER_SHEET, s + 1))}
                className="px-2.5 py-1 text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30 cursor-pointer"
              >
                +
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 ml-1">
              {rowPresets.map((r) => (
                <button
                  key={r.slot}
                  type="button"
                  onClick={() => setStartSlot(r.slot)}
                  className={`px-1.5 py-0.5 text-[10.5px] rounded font-semibold cursor-pointer transition-colors ${
                    startSlot === r.slot
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {template === 'full' && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCutBorders}
                  onChange={(e) => setShowCutBorders(e.target.checked)}
                  className="rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
                />
                <span>Show Cut Borders</span>
              </label>
            )}

            <div className="flex items-center p-0.5 bg-[#E2E8F0] rounded-md text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewTab('sheet')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  viewTab === 'sheet'
                    ? 'bg-white text-[#11161D] font-bold shadow-xs'
                    : 'text-[#64748B]'
                }`}
              >
                2×12 Sheet View
              </button>
              <button
                type="button"
                onClick={() => setViewTab('cards')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  viewTab === 'cards'
                    ? 'bg-white text-[#11161D] font-bold shadow-xs'
                    : 'text-[#64748B]'
                }`}
              >
                Card Preview ({stickers.length})
              </button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F1F5F9]">
          {viewTab === 'sheet' ? (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="bg-white border-2 border-[#CBD5E1] rounded-xl p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-[#64748B] border-b border-[#E2E8F0] pb-2">
                  <div className="flex items-center gap-2 font-bold text-[#11161D]">
                    <LayoutGrid className="w-4 h-4 text-[#1D4ED8]" />
                    <span>
                      LEGAL ({LEGAL_WIDTH_MM}×{LEGAL_HEIGHT_MM} mm) → Centered 15×30 cm ({STICKER_WIDTH_MM}×{STICKER_HEIGHT_MM} mm × 24)
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#E2E8F0] border border-[#94A3B8]" />
                      Skipped
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#DBEAFE] border border-[#2563EB]" />
                      Will Print
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#DCFCE7] border border-[#22C55E]" />
                      Blank
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from({ length: SLOTS_PER_SHEET }, (_, idx) => {
                    const slotNum = idx + 1;
                    const row = Math.floor(idx / GRID_COLS) + 1;
                    const col = (idx % GRID_COLS) + 1;
                    const isSkipped = slotNum < sheetBreakdown.safeStart;
                    const stickerOffset = slotNum - sheetBreakdown.safeStart;
                    const isPrinting = !isSkipped && stickerOffset < stickers.length;
                    const isUnused = !isSkipped && !isPrinting;
                    const sticker = isPrinting ? stickers[stickerOffset] : null;

                    return (
                      <button
                        key={slotNum}
                        type="button"
                        onClick={() => setStartSlot(slotNum)}
                        className={`h-14 rounded-lg px-2.5 py-1.5 text-left flex items-center justify-between gap-2 transition-all cursor-pointer relative border ${
                          isSkipped
                            ? 'bg-[#F8FAFC] border-dashed border-[#CBD5E1] opacity-75 hover:opacity-100 hover:border-[#1D4ED8]'
                            : isPrinting
                              ? 'bg-[#EFF6FF] border-[#3B82F6] shadow-xs hover:border-[#1D4ED8] ring-1 ring-[#93C5FD]'
                              : 'bg-[#F0FDF4] border-dashed border-[#86EFAC] hover:border-[#16A34A]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                              isSkipped
                                ? 'bg-[#E2E8F0] text-[#64748B]'
                                : isPrinting
                                  ? 'bg-[#1D4ED8] text-white'
                                  : 'bg-[#BBF7D0] text-[#166534]'
                            }`}
                          >
                            #{slotNum}
                          </span>
                          <span className="text-[9.5px] font-mono text-[#64748B] shrink-0">
                            R{row}·C{col}
                          </span>

                          {isSkipped && (
                            <span className="text-[10px] font-medium text-[#64748B] flex items-center gap-1 truncate">
                              <Scissors className="w-3 h-3 text-[#94A3B8] shrink-0" />
                              Skipped
                            </span>
                          )}

                          {isPrinting && sticker && (
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-xs font-bold text-[#1D4ED8] shrink-0">
                                {sticker.sizeStr}
                              </span>
                              <span className="text-[10.5px] text-[#334155] font-mono font-semibold truncate">
                                {sticker.shadeCode || sticker.shadeName}
                              </span>
                              {sticker.roomTag && (
                                <span className="text-[10px] text-[#2563EB] font-semibold uppercase truncate hidden sm:inline">
                                  · {sticker.roomTag}
                                </span>
                              )}
                            </div>
                          )}

                          {isUnused && (
                            <span className="text-[10px] font-medium text-[#16A34A] truncate">
                              Blank
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isPrinting && sticker && (
                            <span className="text-[10px] font-mono font-bold text-[#11161D] bg-white px-1.5 py-0.5 rounded border border-[#BFDBFE]">
                              #{sticker.pieceNumber} · {sticker.controlSideCode}
                            </span>
                          )}
                          {slotNum === startSlot && (
                            <span className="font-bold text-[#1D4ED8] uppercase text-[9px] flex items-center gap-0.5">
                              <Check className="w-3 h-3" /> Start
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#64748B] px-1">
                <span>
                  Showing <strong>{stickers.length}</strong> stickers (each{' '}
                  <strong className="font-mono text-[#11161D]">
                    {STICKER_WIDTH_MM}×{STICKER_HEIGHT_MM} mm
                  </strong>
                  ):
                </span>
                <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-[#CBD5E1]">
                  {template === 'fill_only' ? 'Pre-Printed (Fill Blanks Only)' : 'Full Sticker'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 justify-items-center">
                {stickers.map((st) => {
                  const locationTag = [st.roomTag, st.partLabel].filter(Boolean).join(' · ');
                  const isFillOnly = template === 'fill_only';
                  const hideLabels = isFillOnly && previewAsInkOnly;

                  return (
                    <div
                      key={st.id}
                      className={`w-full max-w-[390px] h-[104px] bg-white rounded-md px-2.5 py-1.5 shadow-xs flex items-stretch justify-between select-none relative ${
                        isFillOnly
                          ? 'border border-dashed border-[#94A3B8]'
                          : 'border border-[#CBD5E1]'
                      }`}
                    >
                      <div className="w-[37%] pr-1.5 flex flex-col items-start justify-between text-center overflow-hidden">
                        <div className="w-full flex items-center justify-start gap-1.5 leading-none pt-0.5 pl-3.5 min-h-[15px]">
                          <span className="text-[12px] font-black text-black shrink-0">
                            #{st.pieceNumber}
                          </span>
                          {locationTag && (
                            <span className="text-[10px] font-extrabold text-[#1D4ED8] uppercase truncate">
                              {locationTag}
                            </span>
                          )}
                        </div>

                        {isFillOnly && hideLabels ? (
                          <div className="flex-1 w-full flex items-center justify-center border border-dashed border-[#E2E8F0] rounded text-[8px] text-[#94A3B8]">
                            [Pre-Printed Logo]
                          </div>
                        ) : (
                          <div
                            className={`w-full flex-1 flex flex-col items-center justify-center leading-tight ${
                              isFillOnly ? 'opacity-35 grayscale' : ''
                            }`}
                          >
                            <div className="flex items-start justify-center gap-0.5">
                              <img
                                src={COMPANY_LOGO_URL}
                                alt="SSG"
                                className="h-9 max-w-[90px] object-contain"
                              />
                              <span className="text-[8px] font-bold text-black leading-none">&reg;</span>
                            </div>
                            <div className="text-[7px] font-extrabold tracking-wider uppercase text-black mt-0.5 whitespace-nowrap">
                              SATISFIES YOUR TASTE
                            </div>
                            <div className="text-[8px] font-black tracking-wide uppercase text-black whitespace-nowrap">
                              SSG WINDOW BLINDS
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="w-[63%] pl-1 flex flex-col justify-between text-[11px] leading-[1.1] text-black">
                        {[
                          { label: 'Size', value: st.sizeStr, boldClass: 'font-black text-[13.5px]' },
                          { label: 'Shade', value: st.shadeCode || st.shadeName, boldClass: 'font-black text-[13px]', badge: st.blindTypeBadge },
                          { label: 'Date', value: st.dateStr, boldClass: 'font-extrabold text-[12px]' },
                          { label: 'Order No.', value: st.orderNumber, boldClass: 'font-extrabold text-[11.5px]' },
                          { label: 'Q.C. Sign', value: st.controlSideCode, boldClass: 'font-black text-[13.5px] pl-5' },
                        ].map((row) => (
                          <div key={row.label} className="flex items-baseline whitespace-nowrap">
                            <span
                              className={`w-[66px] font-semibold shrink-0 text-[10.5px] ${
                                hideLabels ? 'invisible' : isFillOnly ? 'text-[#94A3B8]' : 'text-black'
                              }`}
                            >
                              {row.label}
                            </span>
                            <span
                              className={`w-[10px] text-center font-bold shrink-0 ${
                                hideLabels ? 'invisible' : isFillOnly ? 'text-[#94A3B8]' : 'text-black'
                              }`}
                            >
                              :
                            </span>
                            <div className="flex-1 min-w-0 relative pl-1.5 overflow-hidden">
                              {!hideLabels && (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-1.5 right-0 bottom-0 text-[9px] text-[#94A3B8] tracking-widest pointer-events-none truncate"
                                >
                                  .......................................
                                </span>
                              )}
                              <div className="relative z-10 flex items-center gap-2">
                                <span className={`text-black truncate ${row.boldClass}`}>
                                  {row.value}
                                </span>
                                {row.badge && (
                                  <span
                                    title={st.shadeType}
                                    className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border-[1.6px] border-black text-[10px] font-black text-black leading-none shrink-0"
                                  >
                                    {row.badge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E2E5E9] bg-white flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Paper:{' '}
              <strong className="font-mono text-[#11161D]">LEGAL (8.5&quot;×14&quot;)</strong>
              {' · Sheet: '}
              <strong className="font-mono text-[#11161D]">15×30 cm Centered</strong>
              {' · Margins: '}
              <strong className="font-mono text-[#11161D]">T/B 0mm · L/R {SIDE_MARGIN_MM}mm</strong>
            </span>
            <span className="text-[#1D4ED8] font-semibold">
              · Start #{sheetBreakdown.safeStart} ({sheetBreakdown.totalSheets}{' '}
              {sheetBreakdown.totalSheets === 1 ? 'Sheet' : 'Sheets'})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 font-medium text-[#334155] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={printing}
              onClick={handlePrintLegal}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printing ? 'Preparing...' : 'Print Stickers (Legal)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
