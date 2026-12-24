import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  ExternalLink,
  Keyboard,
  Package,
  ScanBarcode,
  User,
  AlertTriangle,
} from 'lucide-react';
import {
  formatDateTimeAr,
  formatIQD,
  sanitizeCode,
  STATUS_MAP,
  type OrderDoc,
  type ScanAction,
  type ScanApiResponse,
  type ScanSource,
} from '../types';

interface SessionScanEntry {
  id: string;
  code: string;
  action: ScanAction;
  ok: boolean;
  msg: string;
  source: ScanSource;
  at: number;
  order?: OrderDoc;
}

interface BarcodeOrderSectionProps {
  isManagerView: boolean;
  onScanCode: (code: string, source: ScanSource) => Promise<ScanApiResponse>;
  onOpenOrder: (order: OrderDoc) => void;
}

const SOURCE_LABELS: Record<ScanSource, string> = {
  camera: 'كاميرا',
  scanner: 'قارئ خارجي',
  manual: 'إدخال يدوي',
};

export function BarcodeOrderSection({
  isManagerView,
  onScanCode,
  onOpenOrder,
}: BarcodeOrderSectionProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [scannerReady, setScannerReady] = useState(true);
  const [lastResult, setLastResult] = useState<SessionScanEntry | null>(null);
  const [sessionLogs, setSessionLogs] = useState<SessionScanEntry[]>([]);

  const qrRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const hidBufferRef = useRef<{ chars: string; lastTime: number; fastCount: number }>({
    chars: '',
    lastTime: 0,
    fastCount: 0,
  });
  const onScanRef = useRef(onScanCode);
  onScanRef.current = onScanCode;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const stopCamera = async () => {
    const inst = qrRef.current;
    qrRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // ignore if already stopped
      }
      try {
        inst.clear();
      } catch {
        // ignore clear errors
      }
    }
    setCameraActive(false);
  };

  const executeScan = async (rawCode: string, source: ScanSource) => {
    const clean = sanitizeCode(rawCode);
    if (!clean || busyRef.current) return;

    const now = Date.now();
    if (
      source === 'camera' &&
      clean === lastScanRef.current.code &&
      now - lastScanRef.current.at < 2400
    ) {
      return;
    }
    lastScanRef.current = { code: clean, at: now };

    setBusy(true);
    try {
      const res = await onScanRef.current(clean, source);
      const entry: SessionScanEntry = {
        id: `${clean}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        code: clean,
        action: res.action,
        ok: res.ok,
        msg: res.msg,
        source,
        at: now,
        order: res.order,
      };
      setLastResult(entry);
      setSessionLogs((prev) => [entry, ...prev].slice(0, 40));

      if (res.ok && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(70);
      }
    } finally {
      setBusy(false);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    await stopCamera();
    try {
      setCameraActive(true);
      await new Promise((r) => window.setTimeout(r, 80));
      const inst = new Html5Qrcode('zaman-section-qr-reader', {
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      qrRef.current = inst;
      await inst.start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: (w, h) => ({
            width: Math.max(190, Math.floor(w * 0.82)),
            height: Math.max(110, Math.floor(h * 0.45)),
          }),
        },
        (decoded) => {
          void executeScan(decoded, 'camera');
        },
        () => {
          // frame decode error ignored
        }
      );
    } catch {
      qrRef.current = null;
      setCameraActive(false);
      setCameraError(
        'تعذّر تشغيل الكاميرا المباشرة. تأكد من منح صلاحية الكاميرا، أو استخدم زر تصوير الباركود / القارئ الخارجي / الإدخال اليدوي.'
      );
    }
  };

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  // Global listener for external USB/Bluetooth barcode scanners (HID keyboard wedge)
  useEffect(() => {
    if (!scannerReady) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      const buf = hidBufferRef.current;

      if (e.key === 'Enter') {
        if (buf.chars.length >= 3 && buf.fastCount >= 2) {
          const scanned = buf.chars;
          buf.chars = '';
          buf.fastCount = 0;
          e.preventDefault();
          void executeScan(scanned, 'scanner');
        } else {
          buf.chars = '';
          buf.fastCount = 0;
        }
        return;
      }

      if (e.key.length === 1) {
        const diff = now - buf.lastTime;
        if (diff > 110) {
          buf.chars = e.key;
          buf.fastCount = 0;
        } else {
          buf.chars += e.key;
          buf.fastCount += 1;
        }
        buf.lastTime = now;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scannerReady]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCameraError('');
    try {
      const q = new Html5Qrcode('zaman-section-qr-photo', {
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      const decoded = await q.scanFile(file, false);
      try {
        q.clear();
      } catch {
        // ignore
      }
      await executeScan(decoded, 'camera');
    } catch {
      setCameraError('لم يتم العثور على باركود واضح في الصورة. قرّب الكاميرا وحاول مرة أخرى.');
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeCode(manual);
    if (!clean || busy) return;
    const isRapidHid =
      hidBufferRef.current.fastCount >= 3 &&
      Date.now() - hidBufferRef.current.lastTime < 200;
    hidBufferRef.current.fastCount = 0;
    setManual('');
    await executeScan(clean, isRapidHid ? 'scanner' : 'manual');
    inputRef.current?.focus();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = Date.now();
    if (e.key.length === 1) {
      if (now - hidBufferRef.current.lastTime < 75) {
        hidBufferRef.current.fastCount += 1;
      } else {
        hidBufferRef.current.fastCount = 0;
      }
      hidBufferRef.current.lastTime = now;
    }
  };

  const renderBannerTone = (entry: SessionScanEntry) => {
    if (entry.ok) {
      return {
        wrap: 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]',
        Icon: CheckCircle2,
      };
    }
    if (entry.action === 'duplicate' || entry.action === 'settled') {
      return {
        wrap: 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]',
        Icon: AlertTriangle,
      };
    }
    return {
      wrap: 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]',
      Icon: AlertCircle,
    };
  };

  const previewOrder = lastResult?.order;
  const previewMeta = previewOrder ? STATUS_MAP[previewOrder.st] : null;
  const sessionSuccessCount = sessionLogs.filter((l) => l.ok).length;
  const sessionFailCount = sessionLogs.filter((l) => !l.ok).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#14142b] flex items-center gap-2">
            <ScanBarcode className="w-6 h-6 text-[#d40000]" />
            إضافة طلب عن طريق الباركود
          </h2>
          <p className="text-xs sm:text-sm text-[#66687a] mt-1">
            {isManagerView
              ? 'امسح باركود الطلب للتحقق منه وجلب بياناته الأصلية المسجلة في النظام.'
              : 'امسح باركود الطلب ليتم جلب بياناته الأصلية وإضافته مباشرة إلى قائمة طلباتك دون إدخال يدوي.'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="text-center">
            <div className="font-num text-lg font-extrabold text-[#065f46] tabular-nums">
              {sessionSuccessCount}
            </div>
            <div className="text-[#66687a]">مضافة بالجلسة</div>
          </div>
          <div className="w-px h-7 bg-[#e7e8ee]" />
          <div className="text-center">
            <div className="font-num text-lg font-extrabold text-[#991b1b] tabular-nums">
              {sessionFailCount}
            </div>
            <div className="text-[#66687a]">مكررة/متعذرة</div>
          </div>
        </div>
      </div>

      {/* Scanner Controls Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[#e7e8ee] rounded-2xl p-5 space-y-4">
            {/* Camera Actions */}
            <div className="flex flex-wrap gap-2.5">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#d40000] text-white font-bold text-sm hover:bg-[#b30000] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                  تشغيل الكاميرا لمسح الباركود
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#14142b] text-white font-bold text-sm hover:bg-[#2a2a48] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CameraOff className="w-5 h-5" />
                  إيقاف الكاميرا
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] font-semibold text-sm hover:bg-[#e7e8ee] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                تصوير الباركود
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handlePhotoUpload(e)}
            />
            <div id="zaman-section-qr-photo" className="hidden" />

            {/* Live camera viewport */}
            {cameraActive && (
              <div className="rounded-2xl overflow-hidden border border-[#e7e8ee] bg-[#f7f7f9]">
                <div id="zaman-section-qr-reader" className="w-full min-h-[220px]" />
              </div>
            )}

            {cameraError && (
              <div className="flex items-start gap-2 rounded-xl bg-[#fff7ed] border border-[#fed7aa] px-3.5 py-2.5 text-xs font-medium text-[#9a3412]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cameraError}</span>
              </div>
            )}

            {/* External USB/Bluetooth Barcode Scanner Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ScanBarcode
                  className={`w-5 h-5 shrink-0 ${
                    scannerReady ? 'text-[#10a37f]' : 'text-[#66687a]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#14142b]">
                    قارئ الباركود الخارجي (USB / Bluetooth)
                  </div>
                  <div className="text-[11px] text-[#66687a]">
                    {scannerReady
                      ? 'جاهز لاستقبال القراءة المباشرة عند تمرير الباركود'
                      : 'متوقف مؤقتاً'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScannerReady((v) => !v)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                  scannerReady
                    ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
                    : 'bg-white border-[#e7e8ee] text-[#66687a]'
                }`}
              >
                {scannerReady ? 'مفعّل' : 'تفعيل'}
              </button>
            </div>

            {/* Manual Input Option */}
            <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#14142b]">
                <Keyboard className="w-4 h-4 text-[#66687a]" />
                إدخال رقم الباركود يدوياً أو باستخدام القارئ
              </label>
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="أدخل رقم الباركود ثم اضغط إضافة أو Enter"
                  autoComplete="off"
                  dir="ltr"
                  className="flex-1 min-h-[48px] px-4 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num font-semibold text-sm focus:outline-none focus:border-[#d40000]"
                />
                <button
                  type="submit"
                  disabled={busy || !manual.trim()}
                  className="min-h-[48px] px-6 rounded-xl bg-[#14142b] text-white font-bold text-sm hover:bg-[#2a2a48] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {busy ? 'جارٍ البحث...' : 'بحث وإضافة'}
                </button>
              </div>
              <p className="text-[11px] text-[#66687a]">
                يتم جلب بيانات الطلب الأصلي من قاعدة البيانات فقط ولا يتم إنشاء طلب فارغ من الصفر.
              </p>
            </form>
          </div>

          {/* Instant Result Banner */}
          {lastResult && (() => {
            const { wrap, Icon } = renderBannerTone(lastResult);
            return (
              <div
                role="status"
                className={`rounded-2xl border px-4 py-3.5 flex items-start gap-3 ${wrap}`}
              >
                <Icon className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{lastResult.msg}</div>
                  <div className="text-[11px] opacity-85 mt-0.5 font-num flex flex-wrap items-center gap-1.5">
                    <span dir="ltr">#{lastResult.code}</span>
                    <span>·</span>
                    <span>{SOURCE_LABELS[lastResult.source]}</span>
                    <span>·</span>
                    <span>{formatDateTimeAr(lastResult.at)}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Session Scan History */}
          {sessionLogs.length > 0 && (
            <div className="bg-white border border-[#e7e8ee] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e7e8ee] flex items-center justify-between">
                <span className="text-xs font-bold text-[#14142b]">
                  عمليات القراءة في هذه الجلسة ({sessionLogs.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSessionLogs([]);
                    setLastResult(null);
                  }}
                  className="text-[11px] font-semibold text-[#66687a] hover:text-[#d40000] cursor-pointer"
                >
                  مسح القائمة
                </button>
              </div>
              <div className="divide-y divide-[#e7e8ee] max-h-72 overflow-y-auto">
                {sessionLogs.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-num font-bold text-[#14142b]" dir="ltr">
                          #{item.code}
                        </span>
                        <span className="text-[#66687a]">· {SOURCE_LABELS[item.source]}</span>
                      </div>
                      <div
                        className={`mt-0.5 font-medium truncate ${
                          item.ok
                            ? 'text-[#065f46]'
                            : item.action === 'duplicate' || item.action === 'settled'
                            ? 'text-[#92400e]'
                            : 'text-[#991b1b]'
                        }`}
                      >
                        {item.msg}
                      </div>
                    </div>
                    {item.order && (
                      <button
                        type="button"
                        onClick={() => onOpenOrder(item.order!)}
                        className="shrink-0 text-[11px] font-bold text-[#d40000] hover:underline cursor-pointer"
                      >
                        فتح
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Fetched Original Order Data Card */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-[#e7e8ee] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#e7e8ee]">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-[#14142b]" />
                <h3 className="text-sm font-bold text-[#14142b]">
                  بيانات الطلب المقروء
                </h3>
              </div>
              {previewOrder && previewMeta && (
                <span
                  className="text-xs font-bold"
                  style={{ color: previewMeta.text }}
                >
                  {previewMeta.t}
                </span>
              )}
            </div>

            {!previewOrder ? (
              <div className="py-10 text-center text-sm text-[#66687a]">
                امسح باركود أي طلب موجود في قاعدة البيانات لعرض بياناته الكاملة هنا فوراً.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="divide-y divide-[#e7e8ee] text-sm">
                  <div className="py-2 flex items-center justify-between gap-3">
                    <span className="text-[#66687a]">رقم الطلب</span>
                    <span className="font-num font-extrabold text-[#14142b]" dir="ltr">
                      #{previewOrder.code}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <span className="text-[#66687a]">حالة الطلب</span>
                    <span
                      className="font-bold text-xs"
                      style={{ color: previewMeta?.text || '#14142b' }}
                    >
                      {previewMeta?.t || previewOrder.st}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <span className="text-[#66687a]">مبلغ الوصل</span>
                    <span className="font-num font-extrabold text-[#d40000] tabular-nums" dir="ltr">
                      {formatIQD(previewOrder.amt)} IQD
                    </span>
                  </div>
                  {previewOrder.cust && (
                    <div className="py-2 flex items-center justify-between gap-3">
                      <span className="text-[#66687a]">اسم الزبون</span>
                      <span className="font-semibold text-[#14142b] text-left">
                        {previewOrder.cust}
                      </span>
                    </div>
                  )}
                  {previewOrder.phone && (
                    <div className="py-2 flex items-center justify-between gap-3">
                      <span className="text-[#66687a]">رقم الهاتف</span>
                      <a
                        href={`tel:${previewOrder.phone}`}
                        className="font-num font-bold text-[#d40000] hover:underline"
                        dir="ltr"
                      >
                        {previewOrder.phone}
                      </a>
                    </div>
                  )}
                  {previewOrder.addr && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <span className="text-[#66687a] shrink-0">العنوان</span>
                      <span className="font-medium text-[#14142b] text-left">
                        {previewOrder.addr}
                      </span>
                    </div>
                  )}
                  {previewOrder.pieces !== undefined && previewOrder.pieces > 0 && (
                    <div className="py-2 flex items-center justify-between gap-3">
                      <span className="text-[#66687a]">عدد القطع</span>
                      <span className="font-num font-bold text-[#14142b] tabular-nums">
                        {previewOrder.pieces}
                      </span>
                    </div>
                  )}
                  {previewOrder.products && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <span className="text-[#66687a] shrink-0">تفاصيل المنتجات</span>
                      <span className="text-[#14142b] text-left text-xs leading-relaxed">
                        {previewOrder.products}
                      </span>
                    </div>
                  )}
                  {previewOrder.note && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <span className="text-[#66687a] shrink-0">ملاحظات الطلب</span>
                      <span className="text-[#14142b] text-left text-xs leading-relaxed">
                        {previewOrder.note}
                      </span>
                    </div>
                  )}
                </div>

                {previewOrder.scannedAt && (
                  <div className="rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] px-3.5 py-2.5 text-[11px] text-[#66687a] space-y-1">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>
                        أُضيف بواسطة:{' '}
                        <strong className="text-[#14142b]">
                          {previewOrder.scannedBy || '—'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-num">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatDateTimeAr(previewOrder.scannedAt)}</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onOpenOrder(previewOrder)}
                  className="w-full min-h-[46px] rounded-xl bg-[#d40000] text-white font-bold text-sm hover:bg-[#b30000] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  فتح الطلب وتحديث حالة التسليم
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
