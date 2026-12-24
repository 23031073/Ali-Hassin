import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Settings2,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  CANCELLED_REASONS,
  DELIVERED_OPTIONS,
  DELIVERY_FORM_STATUSES,
  FIELD_LIMITS,
  formatDateTimeAr,
  formatIQD,
  parseNumeric,
  POSTPONED_REASONS,
  RETURNED_REASONS,
  STATUS_MAP,
  summarizeStatusDetail,
  type OrderDoc,
  type OrderStatusDetails,
  type OrderStatusKey,
} from '../types';

export interface CourierOption {
  value: string;
  label: string;
}

export interface OrderSavePatch {
  st?: OrderStatusKey;
  amt?: number;
  fee?: number;
  note: string;
  statusDetails?: Partial<OrderStatusDetails>;
  cid?: string;
  rc?: boolean;
  cust?: string;
  phone?: string;
  addr?: string;
}

interface OrderSheetProps {
  order: OrderDoc | null;
  isManagerView: boolean;
  currentUid: string;
  courierOptions: CourierOption[];
  onClose: () => void;
  onSave: (order: OrderDoc, patch: OrderSavePatch) => Promise<void>;
  onClaim: (order: OrderDoc) => Promise<void>;
  onDelete: (order: OrderDoc) => Promise<void>;
}

const DELIVERABLE_KEY_SET = new Set<string>(DELIVERY_FORM_STATUSES.map((s) => s.k));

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
  const [selectedSt, setSelectedSt] = useState<OrderStatusKey>('deliver');
  const [deliveredSubType, setDeliveredSubType] = useState<'normal' | 'amount_changed'>('normal');
  const [newAmount, setNewAmount] = useState('');
  const [reason, setReason] = useState('');
  const [returnedPieces, setReturnedPieces] = useState('');
  const [collectedAmount, setCollectedAmount] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [statusNote, setStatusNote] = useState('');

  // Manager basic fields (never delete original data on status switch)
  const [fee, setFee] = useState('');
  const [cid, setCid] = useState('');
  const [cust, setCust] = useState('');
  const [phone, setPhone] = useState('');
  const [addr, setAddr] = useState('');
  const [showManagerEdit, setShowManagerEdit] = useState(false);

  const [showHistory, setShowHistory] = useState(true);
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    const initialSt: OrderStatusKey = DELIVERABLE_KEY_SET.has(order.st)
      ? order.st
      : 'deliver';
    const d = order.statusDetails;

    setSelectedSt(initialSt);
    setDeliveredSubType(
      d?.subType === 'amount_changed' ? 'amount_changed' : 'normal'
    );
    setNewAmount(
      initialSt === 'partial'
        ? String(d?.newAmount ?? order.amt ?? 0)
        : initialSt === 'delivered' && d?.subType === 'amount_changed'
        ? String(d?.newAmount ?? order.amt ?? '')
        : ''
    );
    setReason(d?.reason || '');
    setReturnedPieces(d?.returnedPieces ? String(d.returnedPieces) : '');
    setCollectedAmount(
      d?.collectedAmount !== undefined ? String(d.collectedAmount) : ''
    );
    setTransferTo(d?.transferTo || '');
    setStatusNote(d?.note || '');

    setFee(String(order.fee || 0));
    setCid(order.cid || '');
    setCust(order.cust || '');
    setPhone(order.phone || '');
    setAddr(order.addr || '');
    setShowManagerEdit(false);
    setShowHistory(Boolean(order.history && order.history.length > 0));
    setFormError('');
    setConfirmDelete(false);
  }, [order]);

  if (!order) return null;

  const isMine = order.cid === currentUid;
  const canEdit = isManagerView || (isMine && !order.settled);
  const currentStatusMeta = STATUS_MAP[order.st];
  const selectedStatusMeta =
    DELIVERY_FORM_STATUSES.find((s) => s.k === selectedSt) ||
    STATUS_MAP[selectedSt] ||
    DELIVERY_FORM_STATUSES[0];
  const currentSummary = summarizeStatusDetail(order);
  const history = Array.isArray(order.history) ? order.history : [];
  const hasOriginalDiff =
    order.originalAmt !== undefined && order.originalAmt !== order.amt;

  const handleSelectStatus = (nextSt: OrderStatusKey) => {
    setFormError('');
    setSelectedSt(nextSt);
    // Reset only incompatible dynamic fields when switching status
    if (nextSt !== order.st) {
      setReason('');
      setReturnedPieces('');
      setCollectedAmount('');
      setTransferTo('');
      if (nextSt === 'partial') {
        setNewAmount(String(order.amt || 0));
      } else if (nextSt === 'delivered') {
        setDeliveredSubType('normal');
        setNewAmount('');
      } else {
        setNewAmount('');
      }
    }
  };

  const buildValidatedPatch = (): OrderSavePatch | null => {
    setFormError('');
    const details: Partial<OrderStatusDetails> = {};
    const cleanStatusNote = statusNote.trim().slice(0, FIELD_LIMITS.noteMax);

    if (selectedSt === 'delivered') {
      details.subType = deliveredSubType;
      if (deliveredSubType === 'amount_changed') {
        if (!newAmount.trim()) {
          setFormError('يرجى إدخال مبلغ الوصل الجديد.');
          return null;
        }
        const parsedNewAmt = Math.min(FIELD_LIMITS.amtMax, parseNumeric(newAmount));
        if (!Number.isFinite(parsedNewAmt) || parsedNewAmt < 0) {
          setFormError('يرجى إدخال مبلغ وصل صحيح.');
          return null;
        }
        details.newAmount = parsedNewAmt;
      }
    } else if (selectedSt === 'postponed') {
      if (!reason || !POSTPONED_REASONS.includes(reason as (typeof POSTPONED_REASONS)[number])) {
        setFormError('يرجى اختيار سبب التأجيل من القائمة.');
        return null;
      }
      details.reason = reason;
    } else if (selectedSt === 'returned') {
      if (!reason || !RETURNED_REASONS.includes(reason as (typeof RETURNED_REASONS)[number])) {
        setFormError('يرجى اختيار سبب الإرجاع من القائمة.');
        return null;
      }
      details.reason = reason;
    } else if (selectedSt === 'cancelled') {
      if (!reason || !CANCELLED_REASONS.includes(reason as (typeof CANCELLED_REASONS)[number])) {
        setFormError('يرجى اختيار سبب الإلغاء من القائمة.');
        return null;
      }
      details.reason = reason;
    } else if (selectedSt === 'partial') {
      if (!newAmount.trim()) {
        setFormError('يرجى إدخال مبلغ الوصل.');
        return null;
      }
      const parsedReceipt = Math.min(FIELD_LIMITS.amtMax, parseNumeric(newAmount));
      const parsedPieces = parseNumeric(returnedPieces);
      if (!Number.isFinite(parsedPieces) || parsedPieces < 1 || parsedPieces > FIELD_LIMITS.piecesMax) {
        setFormError('يرجى إدخال عدد القطع الراجعة (1 فأكثر).');
        return null;
      }
      details.newAmount = parsedReceipt;
      details.returnedPieces = parsedPieces;
    } else if (selectedSt === 'returned_paid') {
      if (!reason || !RETURNED_REASONS.includes(reason as (typeof RETURNED_REASONS)[number])) {
        setFormError('يرجى اختيار سبب الراجع من القائمة.');
        return null;
      }
      if (!collectedAmount.trim()) {
        setFormError('يرجى إدخال المبلغ المستلم من الزبون.');
        return null;
      }
      const parsedCollected = Math.min(FIELD_LIMITS.amtMax, parseNumeric(collectedAmount));
      details.reason = reason;
      details.collectedAmount = parsedCollected;
    } else if (selectedSt === 'transferred') {
      const cleanTransfer = transferTo.trim().slice(0, FIELD_LIMITS.transferToMax);
      if (!cleanTransfer) {
        setFormError('يرجى كتابة تفاصيل التحويل أو الجهة المحوّل إليها.');
        return null;
      }
      details.transferTo = cleanTransfer;
    }

    if (cleanStatusNote) {
      details.note = cleanStatusNote;
    }

    const cleanFee = Math.min(FIELD_LIMITS.feeMax, parseNumeric(fee));
    return {
      st: selectedSt,
      note: cleanStatusNote || order.note || '',
      statusDetails: details,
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

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || busy) return;
    const patch = buildValidatedPatch();
    if (!patch) return;
    setBusy(true);
    try {
      await onSave(order, patch);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'تعذّر حفظ الحالة، يرجى المحاولة مرة أخرى.'
      );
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

  const renderDynamicFields = () => {
    if (selectedSt === 'delivered') {
      return (
        <div className="space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#14142b] mb-2">
              اختر نتيجة التسليم <span className="text-[#d40000]">*</span>
            </p>
            <div className="grid grid-cols-1 gap-2">
              {DELIVERED_OPTIONS.map((opt) => {
                const active = deliveredSubType === opt.k;
                return (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setDeliveredSubType(opt.k);
                      if (opt.k === 'amount_changed' && !newAmount) {
                        setNewAmount(String(order.amt || ''));
                      }
                    }}
                    className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-right flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ecfdf5] border-[#10a37f] text-[#065f46]'
                        : 'bg-white border-[#e7e8ee] text-[#14142b] hover:bg-[#f7f7f9]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#10a37f] border-[#10a37f] text-white'
                          : 'border-[#cbd0dc] bg-white'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {deliveredSubType === 'amount_changed' && (
            <div>
              <label className="block text-xs font-semibold text-[#14142b] mb-1">
                مبلغ الوصل الجديد (IQD) <span className="text-[#d40000]">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={newAmount}
                onChange={(e) => {
                  setFormError('');
                  setNewAmount(e.target.value);
                }}
                placeholder={String(order.amt || 0)}
                dir="ltr"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#10a37f] bg-white text-[#14142b] font-num font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-[#10a37f]/20"
              />
              <p className="text-[11px] text-[#66687a] mt-1">
                المبلغ الأصلي محفوظ ولن يُحذف:{' '}
                <span className="font-num font-semibold" dir="ltr">
                  {formatIQD(order.originalAmt ?? order.amt)} IQD
                </span>
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف ملاحظة إن وجدت..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#10a37f] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'postponed') {
      return (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              سبب التأجيل <span className="text-[#d40000]">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => {
                setFormError('');
                setReason(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm font-medium focus:outline-none focus:border-[#ea580c]"
            >
              <option value="">-- اختر سبب التأجيل --</option>
              {POSTPONED_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف تفاصيل موعد التأجيل أو العنوان الجديد..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#ea580c] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'returned') {
      return (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              سبب الإرجاع <span className="text-[#d40000]">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => {
                setFormError('');
                setReason(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm font-medium focus:outline-none focus:border-[#991b1b]"
            >
              <option value="">-- اختر سبب الإرجاع --</option>
              {RETURNED_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف ملاحظة حول الراجع..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#991b1b] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'cancelled') {
      return (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              سبب الإلغاء <span className="text-[#d40000]">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => {
                setFormError('');
                setReason(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm font-medium focus:outline-none focus:border-[#334155]"
            >
              <option value="">-- اختر سبب الإلغاء --</option>
              {CANCELLED_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف ملاحظة حول سبب الإلغاء..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#334155] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'partial') {
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#14142b] mb-1">
                مبلغ الوصل (IQD) <span className="text-[#d40000]">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={newAmount}
                onChange={(e) => {
                  setFormError('');
                  setNewAmount(e.target.value);
                }}
                dir="ltr"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num font-semibold text-sm focus:outline-none focus:border-[#6d28d9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#14142b] mb-1">
                عدد القطع الراجعة <span className="text-[#d40000]">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={returnedPieces}
                onChange={(e) => {
                  setFormError('');
                  setReturnedPieces(e.target.value);
                }}
                placeholder="مثال: 1"
                dir="ltr"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num font-semibold text-sm focus:outline-none focus:border-[#6d28d9]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">ملاحظات</label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="تفاصيل القطع الراجعة أو الاستبدال..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#6d28d9] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'returned_paid') {
      return (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              سبب الراجع <span className="text-[#d40000]">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => {
                setFormError('');
                setReason(e.target.value);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm font-medium focus:outline-none focus:border-[#0369a1]"
            >
              <option value="">-- اختر سبب الراجع --</option>
              {RETURNED_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              مبلغ المستلم من الزبون (IQD) <span className="text-[#d40000]">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={collectedAmount}
              onChange={(e) => {
                setFormError('');
                setCollectedAmount(e.target.value);
              }}
              placeholder="أدخل المبلغ الذي استلمه المندوب فعلياً"
              dir="ltr"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num font-semibold text-sm focus:outline-none focus:border-[#0369a1]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف أي ملاحظات إضافية..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#0369a1] resize-none"
            />
          </div>
        </div>
      );
    }

    if (selectedSt === 'transferred') {
      return (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#14142b] mb-1">
              تفاصيل التحويل أو الجهة المحوّل إليها <span className="text-[#d40000]">*</span>
            </label>
            <input
              type="text"
              value={transferTo}
              onChange={(e) => {
                setFormError('');
                setTransferTo(e.target.value);
              }}
              maxLength={FIELD_LIMITS.transferToMax}
              placeholder="مثال: تحويل إلى فرع الكرادة أو مندوب آخر..."
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#0f766e]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66687a] mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={FIELD_LIMITS.noteMax}
              placeholder="أضف ملاحظة حول التحويل..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#0f766e] resize-none"
            />
          </div>
        </div>
      );
    }

    return (
      <div>
        <label className="block text-xs font-medium text-[#66687a] mb-1">
          ملاحظات (اختياري)
        </label>
        <textarea
          rows={2}
          value={statusNote}
          onChange={(e) => setStatusNote(e.target.value)}
          maxLength={FIELD_LIMITS.noteMax}
          placeholder="أضف ملاحظة للطلب..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000] resize-none"
        />
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14142b]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="sheet-enter bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl border border-[#e7e8ee] p-5 pb-safe max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-[#14142b] font-num" dir="ltr">
                #{order.code}
              </h3>
              {currentStatusMeta && (
                <span
                  className="text-xs font-bold"
                  style={{ color: currentStatusMeta.text }}
                >
                  · {order.rc === false ? 'لم تُمسح بعد' : currentStatusMeta.t}
                </span>
              )}
              {order.settled && (
                <span className="text-xs font-semibold text-[#065f46]">· مسوّى</span>
              )}
            </div>
            {order.statusDetails?.updatedAt ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#66687a] mt-1">
                <span className="inline-flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {order.statusDetails.updatedBy || 'غير معروف'}
                  {order.statusDetails.updatedByRole === 'manager'
                    ? ' (مدير)'
                    : ' (مندوب)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-num">
                  <Clock className="w-3 h-3" />
                  {formatDateTimeAr(order.statusDetails.updatedAt)}
                </span>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Original order summary (preserved read-only overview) */}
        <div className="mb-4 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] divide-y divide-[#e7e8ee] px-4">
          <div className="py-2.5 flex items-center justify-between gap-4 text-sm">
            <span className="text-[#66687a]">مبلغ الطلب</span>
            <div className="flex items-center gap-2 font-num" dir="ltr">
              {hasOriginalDiff && (
                <span className="text-xs text-[#66687a] line-through tabular-nums">
                  {formatIQD(order.originalAmt)}
                </span>
              )}
              <span className="font-bold text-[#14142b] tabular-nums">
                {formatIQD(order.amt)} IQD
              </span>
            </div>
          </div>
          <div className="py-2 flex items-center justify-between gap-4 text-xs">
            <span className="text-[#66687a]">أجرة المندوب</span>
            <span className="font-num font-semibold text-[#14142b] tabular-nums" dir="ltr">
              {formatIQD(order.fee)} IQD
            </span>
          </div>
          {order.cust && (
            <div className="py-2 flex items-center justify-between gap-4 text-sm">
              <span className="text-[#66687a]">الزبون</span>
              <span className="font-semibold text-[#14142b]">{order.cust}</span>
            </div>
          )}
          {order.phone && (
            <div className="py-2 flex items-center justify-between gap-4 text-sm">
              <span className="text-[#66687a]">الهاتف</span>
              <a
                href={`tel:${order.phone}`}
                className="font-num font-semibold text-[#d40000] hover:underline"
                dir="ltr"
              >
                {order.phone}
              </a>
            </div>
          )}
          {order.addr && (
            <div className="py-2 flex items-start justify-between gap-4 text-sm">
              <span className="text-[#66687a] shrink-0">العنوان</span>
              <span className="font-medium text-[#14142b] text-left">{order.addr}</span>
            </div>
          )}
          {order.pieces !== undefined && order.pieces > 0 && (
            <div className="py-2 flex items-center justify-between gap-4 text-sm">
              <span className="text-[#66687a]">عدد القطع</span>
              <span className="font-num font-bold text-[#14142b] tabular-nums">
                {order.pieces}
              </span>
            </div>
          )}
          {order.products && (
            <div className="py-2 flex items-start justify-between gap-4 text-xs">
              <span className="text-[#66687a] shrink-0">تفاصيل المنتجات</span>
              <span className="text-[#14142b] text-left">{order.products}</span>
            </div>
          )}
          {order.addedByScan && order.scannedBy && (
            <div className="py-2 flex items-center justify-between gap-4 text-xs">
              <span className="text-[#66687a]">أُضيف بالباركود بواسطة</span>
              <span className="font-semibold text-[#14142b]">
                {order.scannedBy}
                {order.scannedAt ? ` · ${formatDateTimeAr(order.scannedAt)}` : ''}
              </span>
            </div>
          )}
          {currentSummary && (
            <div className="py-2 flex items-start justify-between gap-4 text-xs">
              <span className="text-[#66687a] shrink-0">آخر تفاصيل الحالة</span>
              <span
                className="font-semibold text-left"
                style={{ color: currentStatusMeta?.text || '#14142b' }}
              >
                {currentSummary}
              </span>
            </div>
          )}
          {order.note && (
            <div className="py-2 flex items-start justify-between gap-4 text-xs">
              <span className="text-[#66687a] shrink-0">الملاحظة</span>
              <span className="text-[#14142b] text-left">{order.note}</span>
            </div>
          )}
        </div>

        {/* Access / Claim guards */}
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
          <form onSubmit={(e) => void handleConfirmSave(e)} className="space-y-4">
            {/* Step 1: Unified Status Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-[#14142b]">
                  اختر حالة تسليم الطلب
                </p>
                <span className="text-[11px] text-[#66687a]">
                  تظهر الحقول تلقائياً حسب الحالة
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DELIVERY_FORM_STATUSES.map((s) => {
                  const active = selectedSt === s.k;
                  return (
                    <button
                      key={s.k}
                      type="button"
                      disabled={busy}
                      onClick={() => handleSelectStatus(s.k)}
                      style={{
                        backgroundColor: active ? s.c : s.softBg,
                        color: active ? '#ffffff' : s.text,
                        borderColor: active ? s.c : '#e7e8ee',
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 text-right transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <span className="leading-snug">{s.t}</span>
                      {active && <Check className="w-4 h-4 shrink-0" strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Dynamic Fields ONLY for selectedSt */}
            <div
              className="rounded-2xl border bg-[#fcfcfd] p-4 space-y-3"
              style={{ borderColor: selectedStatusMeta.c }}
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#e7e8ee]">
                <span
                  className="text-sm font-bold"
                  style={{ color: selectedStatusMeta.text }}
                >
                  حقول حالة: {selectedStatusMeta.t}
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: selectedStatusMeta.c }}
                />
              </div>

              {renderDynamicFields()}
            </div>

            {/* Inline Validation / Server Error */}
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs font-semibold text-[#991b1b]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Confirm & Save */}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#d40000] text-white font-bold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'جارٍ الحفظ...' : 'تأكيد وحفظ الحالة'}
            </button>

            {/* Manager-only Original Data Edit Section (collapsible) */}
            {isManagerView && (
              <div className="pt-2 border-t border-[#e7e8ee]">
                <button
                  type="button"
                  onClick={() => setShowManagerEdit((v) => !v)}
                  className="w-full flex items-center justify-between py-2 text-xs font-semibold text-[#66687a] hover:text-[#14142b] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Settings2 className="w-3.5 h-3.5" />
                    تعديل بيانات الطلب الأساسية والمندوب
                  </span>
                  {showManagerEdit ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showManagerEdit && (
                  <div className="mt-2 space-y-3 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] p-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#66687a] mb-1">
                        المندوب المكلّف
                      </label>
                      <select
                        value={cid}
                        onChange={(e) => setCid(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
                      >
                        <option value="">غير موزّع</option>
                        {courierOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-[#66687a] mb-1">
                          اسم الزبون
                        </label>
                        <input
                          type="text"
                          value={cust}
                          onChange={(e) => setCust(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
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
                          className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-[#66687a] mb-1">
                          العنوان
                        </label>
                        <input
                          type="text"
                          value={addr}
                          onChange={(e) => setAddr(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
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
                          dir="ltr"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className={`w-full min-h-[42px] rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                        confirmDelete
                          ? 'bg-[#991b1b] text-white'
                          : 'bg-white border border-[#fecaca] text-[#991b1b] hover:bg-[#fef2f2]'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                      {confirmDelete ? 'اضغط مرة ثانية لتأكيد الحذف' : 'حذف الطلب'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </form>
        )}

        {/* Order History Timeline */}
        <div className="mt-5 pt-4 border-t border-[#e7e8ee]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-[#14142b] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#66687a]" />
              سجل الحالات السابقة
              <span className="font-num text-[#66687a]">({history.length})</span>
            </span>
            {showHistory ? (
              <ChevronUp className="w-4 h-4 text-[#66687a]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#66687a]" />
            )}
          </button>

          {showHistory && (
            <div className="mt-3 space-y-2.5">
              {history.length === 0 ? (
                <p className="text-xs text-[#66687a] py-2">
                  لا توجد تحديثات سابقة مسجلة لهذا الطلب بعد.
                </p>
              ) : (
                history.map((h) => {
                  const meta = STATUS_MAP[h.st];
                  return (
                    <div
                      key={h.id}
                      className="rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] px-3.5 py-2.5 text-xs"
                      style={{ borderRightWidth: '3px', borderRightColor: meta?.c || '#66687a' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className="font-bold"
                          style={{ color: meta?.text || '#14142b' }}
                        >
                          {meta?.t || h.st}
                          {h.subType === 'amount_changed'
                            ? ' · تغيير مبلغ الوصل'
                            : h.subType === 'normal' && h.st === 'delivered'
                            ? ' · بنجاح'
                            : ''}
                        </span>
                        <span className="font-num text-[11px] text-[#66687a]">
                          {formatDateTimeAr(h.updatedAt)}
                        </span>
                      </div>

                      <div className="mt-1 space-y-0.5 text-[#14142b]">
                        {h.reason && (
                          <div>
                            <span className="text-[#66687a]">السبب: </span>
                            <span className="font-medium">{h.reason}</span>
                          </div>
                        )}
                        {h.previousAmt !== undefined &&
                          h.amt !== undefined &&
                          h.previousAmt !== h.amt && (
                            <div className="font-num">
                              <span className="text-[#66687a]">المبلغ: </span>
                              <span className="line-through text-[#66687a]">
                                {formatIQD(h.previousAmt)}
                              </span>
                              {' ← '}
                              <span className="font-bold">{formatIQD(h.amt)} IQD</span>
                            </div>
                          )}
                        {h.returnedPieces !== undefined && (
                          <div className="font-num">
                            <span className="text-[#66687a]">القطع الراجعة: </span>
                            <span className="font-semibold">{h.returnedPieces}</span>
                          </div>
                        )}
                        {h.collectedAmount !== undefined && (
                          <div className="font-num">
                            <span className="text-[#66687a]">المبلغ المستلم: </span>
                            <span className="font-semibold">
                              {formatIQD(h.collectedAmount)} IQD
                            </span>
                          </div>
                        )}
                        {h.transferTo && (
                          <div>
                            <span className="text-[#66687a]">التحويل إلى: </span>
                            <span className="font-medium">{h.transferTo}</span>
                          </div>
                        )}
                        {h.note && (
                          <div>
                            <span className="text-[#66687a]">ملاحظة: </span>
                            <span>{h.note}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-1.5 text-[11px] text-[#66687a]">
                        بواسطة: <span className="font-semibold text-[#14142b]">{h.updatedBy}</span>
                        {h.updatedByRole === 'manager' ? ' (مدير)' : ' (مندوب)'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
