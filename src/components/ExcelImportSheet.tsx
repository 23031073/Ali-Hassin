import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { FileSpreadsheet, X } from 'lucide-react';
import {
  FIELD_LIMITS,
  parseExcelAmount,
  sanitizeCode,
  type AppConfig,
  type CourierDoc,
} from '../types';

interface ExcelImportSheetProps {
  open: boolean;
  initialCid: string;
  couriers: CourierDoc[];
  existingCodes: Set<string>;
  cfg: AppConfig;
  onClose: () => void;
  onImport: (
    rows: Array<{
      code: string;
      amt: number;
      fee: number;
      pieces?: number;
      products?: string;
      note?: string;
      cust: string;
      phone: string;
      addr: string;
      cid: string;
    }>
  ) => Promise<{ added: number; skipped: number }>;
}

const RX = {
  code: /باركود|barcode|وصل|رقم الطلب|code|tracking|awb|^id$/i,
  amt: /مبلغ|سعر|amount|price|cod|قيمة|المطلوب/i,
  name: /اسم|زبون|عميل|مستلم|name|customer/i,
  phone: /هاتف|موبايل|جوال|phone|mobile|tel/i,
  addr: /عنوان|منطقة|محافظة|address|area|city/i,
  pieces: /قطع|عدد|كمية|qty|quantity|pieces|count/i,
  products: /منتج|بضاعة|تفاصيل|نوع|صنف|product|item|desc/i,
  note: /ملاحظ|note|comment|remark/i,
};

export function ExcelImportSheet({
  open,
  initialCid,
  couriers,
  existingCodes,
  cfg,
  onClose,
  onImport,
}: ExcelImportSheetProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedCid, setSelectedCid] = useState(initialCid);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<unknown[][]>([]);
  const [mapCode, setMapCode] = useState(0);
  const [mapAmt, setMapAmt] = useState(-1);
  const [mapName, setMapName] = useState(-1);
  const [mapPhone, setMapPhone] = useState(-1);
  const [mapAddr, setMapAddr] = useState(-1);
  const [mapPieces, setMapPieces] = useState(-1);
  const [mapProducts, setMapProducts] = useState(-1);
  const [mapNote, setMapNote] = useState(-1);
  const [info, setInfo] = useState('');
  const [err, setErr] = useState('');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedCid(initialCid);
    }
  }, [open, initialCid]);

  const reset = () => {
    setHeaders([]);
    setRows([]);
    setInfo('');
    setErr('');
    setImporting(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils
        .sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: false })
        .filter((r) => r.some((c) => String(c ?? '').trim()));

      if (rawRows.length < 2) {
        setErr('الملف فارغ أو لا يحتوي على صفوف بيانات.');
        return;
      }

      const head = rawRows[0].map((h) => String(h ?? ''));
      const dataRows = rawRows.slice(1);
      setHeaders(head);
      setRows(dataRows);

      const findCol = (rx: RegExp, fallback: number) => {
        const idx = head.findIndex((h) => rx.test(h));
        return idx >= 0 ? idx : fallback;
      };

      setMapCode(findCol(RX.code, 0));
      setMapAmt(findCol(RX.amt, -1));
      setMapName(findCol(RX.name, -1));
      setMapPhone(findCol(RX.phone, -1));
      setMapAddr(findCol(RX.addr, -1));
      setMapPieces(findCol(RX.pieces, -1));
      setMapProducts(findCol(RX.products, -1));
      setMapNote(findCol(RX.note, -1));
      setInfo(`تمت قراءة ${dataRows.length} طلب. تأكد من الأعمدة والمندوب ثم اضغط استيراد.`);
    } catch {
      setErr('تعذّرت قراءة الملف. تأكد من أنه بصيغة xlsx أو xls أو csv.');
    }
  };

  const handleRunImport = async () => {
    if (!rows.length || importing) return;
    setImporting(true);
    setErr('');

    const seen = new Set(existingCodes);
    const jobs: Array<{
      code: string;
      amt: number;
      fee: number;
      pieces?: number;
      products?: string;
      note?: string;
      cust: string;
      phone: string;
      addr: string;
      cid: string;
    }> = [];

    for (const r of rows) {
      const code = sanitizeCode(String(r[mapCode] ?? ''));
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const rawPieces = mapPieces >= 0 ? parseExcelAmount(r[mapPieces]) : 0;
      jobs.push({
        code,
        amt: mapAmt >= 0 ? parseExcelAmount(r[mapAmt]) : 0,
        fee: Math.min(FIELD_LIMITS.feeMax, cfg.fee || 0),
        ...(rawPieces > 0 ? { pieces: Math.min(FIELD_LIMITS.piecesMax, rawPieces) } : {}),
        ...(mapProducts >= 0
          ? { products: String(r[mapProducts] ?? '').trim().slice(0, FIELD_LIMITS.productsMax) }
          : {}),
        ...(mapNote >= 0
          ? { note: String(r[mapNote] ?? '').trim().slice(0, FIELD_LIMITS.noteMax) }
          : {}),
        cust: mapName >= 0 ? String(r[mapName] ?? '').trim().slice(0, FIELD_LIMITS.custMax) : '',
        phone: mapPhone >= 0 ? String(r[mapPhone] ?? '').trim().slice(0, FIELD_LIMITS.phoneMax) : '',
        addr: mapAddr >= 0 ? String(r[mapAddr] ?? '').trim().slice(0, FIELD_LIMITS.addrMax) : '',
        cid: selectedCid,
      });
    }

    if (!jobs.length) {
      setErr('كل الطلبات في الملف موجودة مسبقاً أو لا تحتوي على باركود صالح.');
      setImporting(false);
      return;
    }

    try {
      await onImport(jobs);
      handleClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'تعذّر استيراد الطلبات.');
    } finally {
      setImporting(false);
    }
  };

  if (!open) return null;

  const renderSelect = (
    label: string,
    value: number,
    onChange: (n: number) => void,
    required = false
  ) => (
    <div className="mb-3">
      <label className="block text-xs font-medium text-[#66687a] mb-1">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
      >
        {!required && <option value={-1}>— بدون —</option>}
        {headers.map((h, i) => (
          <option key={i} value={i}>
            {h || `عمود ${i + 1}`}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14142b]/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
      onClick={handleClose}
    >
      <div
        className="sheet-enter bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#e7e8ee] p-5 pb-safe max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#14142b]">رفع طلبات من ملف إكسل</h3>
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-3">
          <label className="block text-xs font-medium text-[#66687a] mb-1">
            توزيع الطلبات على
          </label>
          <select
            value={selectedCid}
            onChange={(e) => setSelectedCid(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
          >
            <option value="">بدون مندوب (أوزّعها لاحقاً)</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.active ? '' : '(موقوف)'}
              </option>
            ))}
          </select>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => void handleFile(e)}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full min-h-[48px] mb-3 px-4 py-2.5 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] font-semibold text-sm hover:bg-[#e7e8ee] transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4 text-[#10a37f]" />
          اختيار ملف إكسل (xlsx / xls / csv)
        </button>

        <p className="text-xs text-[#66687a] mb-4 leading-relaxed">
          السطر الأول يجب أن يحتوي على عناوين الأعمدة (باركود، مبلغ، اسم، هاتف، عنوان).
        </p>

        {err && (
          <div className="mb-3 p-3 rounded-xl bg-[#fff1f1] text-[#990000] text-sm">{err}</div>
        )}

        {headers.length > 0 && (
          <div className="pt-3 border-t border-[#e7e8ee]">
            <p className="text-xs text-[#065f46] font-medium mb-3">{info}</p>
            {renderSelect('عمود الباركود (إجباري)', mapCode, setMapCode, true)}
            {renderSelect('عمود المبلغ', mapAmt, setMapAmt)}
            {renderSelect('عمود اسم الزبون', mapName, setMapName)}
            {renderSelect('عمود الهاتف', mapPhone, setMapPhone)}
            {renderSelect('عمود العنوان', mapAddr, setMapAddr)}
            {renderSelect('عمود عدد القطع (اختياري)', mapPieces, setMapPieces)}
            {renderSelect('عمود تفاصيل المنتجات (اختياري)', mapProducts, setMapProducts)}
            {renderSelect('عمود الملاحظات (اختياري)', mapNote, setMapNote)}

            <button
              type="button"
              onClick={() => void handleRunImport()}
              disabled={importing}
              className="w-full min-h-[48px] mt-2 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {importing ? 'جارٍ استيراد الطلبات...' : 'استيراد الطلبات الآن'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
