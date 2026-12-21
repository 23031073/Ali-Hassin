import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Check, X } from 'lucide-react';
import { sanitizeCode } from '../types';

interface BarcodeScannerSheetProps {
  open: boolean;
  isManagerView: boolean;
  onClose: () => void;
  onScanCode: (code: string) => Promise<{ ok: boolean; msg: string }>;
}

export function BarcodeScannerSheet({
  open,
  isManagerView,
  onClose,
  onScanCode,
}: BarcodeScannerSheetProps) {
  const [manual, setManual] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const [session, setSession] = useState<{ code: string; msg: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const qrRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onScanRef = useRef(onScanCode);
  onScanRef.current = onScanCode;

  const stopCamera = async () => {
    const inst = qrRef.current;
    qrRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // ignore stop errors when camera was not active
      }
      try {
        inst.clear();
      } catch {
        // ignore clear errors
      }
    }
  };

  const handleDecoded = async (raw: string) => {
    const clean = sanitizeCode(raw);
    if (!clean) return;
    const now = Date.now();
    if (clean === lastScanRef.current.code && now - lastScanRef.current.at < 2600) {
      return;
    }
    lastScanRef.current = { code: clean, at: now };

    const res = await onScanRef.current(clean);
    if (res.ok) {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(60);
      }
      setSession((prev) => [{ code: clean, msg: res.msg }, ...prev]);
    }
  };

  useEffect(() => {
    if (!open) {
      void stopCamera();
      return;
    }

    setSession([]);
    setManual('');
    setScanMsg(
      isManagerView
        ? 'الطلبات الممسوحة تُسجَّل غير موزّعة ويمكنك توزيعها على المناديب لاحقاً.'
        : 'وجّه الكاميرا نحو باركود الطلب لاستلامه وتسجيله في حسابك.'
    );

    let cancelled = false;
    const startCamera = async () => {
      try {
        const inst = new Html5Qrcode('zaman-qr-reader', {
          useBarCodeDetectorIfSupported: true,
          verbose: false,
        });
        qrRef.current = inst;
        await inst.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (w, h) => ({
              width: Math.max(180, Math.floor(w * 0.8)),
              height: Math.max(110, Math.floor(h * 0.45)),
            }),
          },
          (decoded) => {
            if (!cancelled) void handleDecoded(decoded);
          },
          () => {
            // frame read failure ignored
          }
        );
      } catch {
        qrRef.current = null;
        if (!cancelled) {
          setScanMsg(
            'الكاميرا المباشرة غير متاحة هنا. اضغط «تصوير الباركود» أو أدخل الرقم يدوياً.'
          );
        }
      }
    };

    const timer = window.setTimeout(() => void startCamera(), 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      void stopCamera();
    };
  }, [open, isManagerView]);

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const q = new Html5Qrcode('zaman-qr-photo', {
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      const result = await q.scanFile(file, false);
      try {
        q.clear();
      } catch {
        // ignore
      }
      await handleDecoded(result);
    } catch {
      setScanMsg('لم يتم العثور على باركود واضح في الصورة. قرّب الكاميرا وأعد المحاولة.');
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeCode(manual);
    if (!clean || busy) return;
    setBusy(true);
    try {
      const res = await onScanCode(clean);
      if (res.ok) {
        setSession((prev) => [{ code: clean, msg: res.msg }, ...prev]);
      }
      setManual('');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14142b]/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="sheet-enter bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#e7e8ee] p-5 pb-safe max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#14142b]">مسح باركود الطلب</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id="zaman-qr-reader"
          className="w-full rounded-2xl overflow-hidden bg-[#f7f7f9] mb-3 min-h-[140px]"
        />
        <div id="zaman-qr-photo" className="hidden" />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => void handlePhoto(e)}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[44px] mb-3 px-4 py-2.5 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] font-semibold text-sm hover:bg-[#e7e8ee] transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          تصوير الباركود بكاميرا الهاتف
        </button>

        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#f7f7f9] text-sm mb-3">
          <span className="text-[#66687a]">تم مسحها في هذه الجلسة</span>
          <span className="font-num font-bold text-[#d40000]">{session.length}</span>
        </div>

        {scanMsg && <p className="text-xs text-[#66687a] mb-3 leading-relaxed">{scanMsg}</p>}

        <form onSubmit={(e) => void handleManualSubmit(e)} className="flex gap-2">
          <input
            type="text"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="أو اكتب رقم الباركود ثم Enter"
            autoComplete="off"
            dir="ltr"
            className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
          />
          <button
            type="submit"
            disabled={busy || !manual.trim()}
            className="min-h-[46px] px-5 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            إضافة
          </button>
        </form>

        {session.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#e7e8ee] space-y-2">
            {session.slice(0, 8).map((item, idx) => (
              <div
                key={`${item.code}-${idx}`}
                className="flex items-center justify-between py-2 px-3 rounded-xl bg-[#f7f7f9] text-sm"
              >
                <span className="font-num font-semibold text-[#14142b]" dir="ltr">
                  #{item.code}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#065f46]">
                  <Check className="w-3.5 h-3.5" />
                  تمت
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
