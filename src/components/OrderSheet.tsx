import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  ALL_STATUSES,
  FIELD_LIMITS,
  parseNumeric,
  type OrderDoc,
  type OrderStatusKey,
} from '../types';

export interface CourierOption {
  value: string;
  label: string;
}

interface OrderSheetProps {
  order: OrderDoc | null;
  isManagerView: boolean;
  currentUid: string;
  courierOptions: CourierOption[];
  onClose: () => void;
  onSave: (
    order: OrderDoc,
    patch: {
      st?: OrderStatusKey;
      amt: number;
      fee?: number;
      note: string;
      cid?: string;
      rc?: boolean;
      cust?: string;
      phone?: string;
      addr?: string;
    }
  ) => Promise<void>;
  onClaim: (order: OrderDoc) => Promise<void>;
  onDelete: (order: OrderDoc) => Promise<void>;
}

export function OrderSheet({
  order,
  isManagerView,
  currentUid,
  courierOptions,
  onClose,
  onSave,
  onClaim,
  onDelete,
}: OrderSheetProps) {
  const [amt, setAmt] = useState('');
  const [fee, setFee] = useState('');
  const [note, setNote] = useState('');
  const [cid, setCid] = useState('');
  const [cust, setCust] = useState('');
  const [phone, setPhone] = useState('');
  const [addr, setAddr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    setAmt(order.amt ? String(order.amt) : '');
    setFee(String(order.fee || 0));
    setNote(order.note || '');
    setCid(order.cid || '');
    setCust(order.cust || '');
    setPhone(order.phone || '');
    setAddr(order.addr || '');
    setConfirmDelete(false);
  }, [order]);

  if (!order) return null;

  const isMine = order.cid === currentUid;
  const canEdit = isManagerView || (isMine && !order.settled);

  const buildPatch = (overrideSt?: OrderStatusKey) => {
    const cleanAmt = Math.min(FIELD_LIMITS.amtMax, parseNumeric(amt));
    const cleanFee = Math.min(FIELD_LIMITS.feeMax, parseNumeric(fee));
    return {
      st: overrideSt,
      amt: cleanAmt,
      note: note.trim().slice(0, FIELD_LIMITS.noteMax),
      ...(isManagerView
        ? {
            fee: cleanFee,
            cid,
            cust: cust.trim().slice(0, FIELD_LIMITS.custMax),
            phone: phone.trim().slice(0, FIELD_LIMITS.phoneMax),
            addr: addr.trim().slice(0, FIELD_LIMITS.addrMax),
          }
        : { rc: true }),
    };
  };

  const handleStatus = async (st: OrderStatusKey) => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      await onSave(order, buildPatch(st));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      await onSave(order, buildPatch());
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onClaim(order);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 3200);
      return;
    }
    setBusy(true);
    try {
      await onDelete(order);
      onClose();
    } finally {
      setBusy(false);
    }
  };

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
          <div>
            <h3 className="text-lg font-bold text-[#14142b] font-num" dir="ltr">
              #{order.code}
            </h3>
            {order.settled && (
              <p className="text-xs text-[#065f46] font-medium mt-0.5">تمت تسوية هذا الطلب</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(order.cust || order.phone || order.addr) && !isManagerView && (
          <div className="mb-4 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] divide-y divide-[#e7e8ee] px-4">
            {order.cust && (
              <div className="py-2.5 flex justify-between text-sm">
                <span className="text-[#66687a]">الزبون</span>
                <span className="font-semibold text-[#14142b]">{order.cust}</span>
              </div>
            )}
            {order.phone && (
              <div className="py-2.5 flex justify-between text-sm">
                <span className="text-[#66687a]">الهاتف</span>
                <a
                  href={`tel:${order.phone}`}
                  className="font-num font-semibold text-[#d40000]"
                  dir="ltr"
                >
                  {order.phone}
                </a>
              </div>
            )}
            {order.addr && (
              <div className="py-2.5 flex justify-between gap-4 text-sm">
                <span className="text-[#66687a] shrink-0">العنوان</span>
                <span className="font-medium text-[#14142b] text-left">{order.addr}</span>
              </div>
            )}
          </div>
        )}

        {!isManagerView && !order.cid ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClaim()}
            className="w-full min-h-[48px] rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'جارٍ الاستلام...' : 'استلام هذا الطلب وإضافته لحسابي'}
          </button>
        ) : !isManagerView && !isMine ? (
          <p className="text-sm text-[#66687a] text-center py-6">
            هذا الطلب مسجّل مع مندوب آخر.
          </p>
        ) : !isManagerView && order.settled ? (
          <div className="text-sm text-[#66687a] text-center py-4">
            تمت تسوية هذا الطلب مالياً ولا يمكن تعديله من حساب المندوب.
          </div>
        ) : (
          <div>
            <p className="text-xs font-medium text-[#66687a] mb-2">تغيير الحالة</p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {ALL_STATUSES.map((s) => {
                const active = order.st === s.k;
                return (
                  <button
                    key={s.k}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStatus(s.k)}
                    style={{
                      backgroundColor: active ? s.c : s.softBg,
                      color: active ? '#ffffff' : s.text,
                      borderColor: active ? s.c : '#e7e8ee',
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-transform active:scale-[0.98] cursor-pointer"
                  >
                    {s.t}
                  </button>
                );
              })}
            </div>

            {isManagerView && (
              <>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  المندوب المكلّف
                </label>
                <select
                  value={cid}
                  onChange={(e) => setCid(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm mb-3 focus:outline-none focus:border-[#d40000]"
                >
                  <option value="">غير موزّع</option>
                  {courierOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2.5 mb-3">
                  <div>
                    <label className="block text-xs font-medium text-[#66687a] mb-1">
                      اسم الزبون
                    </label>
                    <input
                      type="text"
                      value={cust}
                      onChange={(e) => setCust(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#66687a] mb-1">
                      هاتف الزبون
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      dir="ltr"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                    />
                  </div>
                </div>

                <label className="block text-xs font-medium text-[#66687a] mb-1">العنوان</label>
                <input
                  type="text"
                  value={addr}
                  onChange={(e) => setAddr(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm mb-3 focus:outline-none focus:border-[#d40000]"
                />
              </>
            )}

            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  مبلغ الطلب (IQD)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={amt}
                  onChange={(e) => setAmt(e.target.value)}
                  dir="ltr"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  أجرة المندوب (IQD)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  readOnly={!isManagerView}
                  dir="ltr"
                  className={`w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] font-num text-sm focus:outline-none ${
                    isManagerView
                      ? 'bg-white text-[#14142b] focus:border-[#d40000]'
                      : 'bg-[#f7f7f9] text-[#66687a]'
                  }`}
                />
              </div>
            </div>

            <label className="block text-xs font-medium text-[#66687a] mb-1">ملاحظة</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm mb-4 focus:outline-none focus:border-[#d40000]"
            />

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="w-full min-h-[48px] rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
            </button>

            {isManagerView && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className={`mt-2.5 w-full min-h-[44px] rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  confirmDelete
                    ? 'bg-[#991b1b] text-white'
                    : 'bg-[#f7f7f9] text-[#991b1b] hover:bg-[#fef2f2]'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                {confirmDelete ? 'اضغط مرة ثانية لتأكيد الحذف' : 'حذف الطلب'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
