import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatIQD, STATUS_MAP, summarizeStatusDetail, type OrderDoc } from '../types';

interface SearchSheetProps {
  open: boolean;
  orders: OrderDoc[];
  isManagerView: boolean;
  resolveCourierName: (cid: string) => string;
  onClose: () => void;
  onSelectOrder: (order: OrderDoc) => void;
}

export function SearchSheet({
  open,
  orders,
  isManagerView,
  resolveCourierName,
  onClose,
  onSelectOrder,
}: SearchSheetProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const t = window.setTimeout(() => inputRef.current?.focus(), 100);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? orders
        .filter((o) =>
          `${o.code} ${o.cust} ${o.phone} ${o.addr} ${o.note} ${summarizeStatusDetail(o)} ${o.statusDetails?.transferTo || ''}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 40)
    : orders.slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14142b]/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="sheet-enter bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#e7e8ee] p-5 pb-safe max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold text-[#14142b]">بحث عن طلب</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-full bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative mb-3">
          <Search className="w-4 h-4 text-[#66687a] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="رقم الباركود، اسم الزبون، الهاتف، أو الملاحظة"
            className="w-full min-h-[46px] pr-10 pl-4 rounded-xl border border-[#e7e8ee] bg-[#f7f7f9] text-[#14142b] text-sm focus:outline-none focus:bg-white focus:border-[#d40000]"
          />
        </div>

        <div className="overflow-y-auto flex-1 divide-y divide-[#e7e8ee]">
          {filtered.length === 0 ? (
            <p className="text-center text-sm text-[#66687a] py-8">
              لا يوجد طلب مطابق للبحث.
            </p>
          ) : (
            filtered.map((o) => {
              const s = STATUS_MAP[o.st];
              return (
                <button
                  key={o.code}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectOrder(o);
                  }}
                  className="w-full py-3 px-1 flex items-center justify-between gap-3 text-right hover:bg-[#f7f7f9] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-num font-bold text-sm text-[#14142b]" dir="ltr">
                      #{o.code}
                    </div>
                    <div className="text-xs text-[#66687a] truncate mt-0.5">
                      {[
                        o.cust || o.note || 'بدون اسم',
                        summarizeStatusDetail(o),
                        isManagerView ? resolveCourierName(o.cid) : '',
                        o.rc === false ? 'لم تُمسح' : s?.t,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="font-num font-bold text-sm text-[#14142b]" dir="ltr">
                      {formatIQD(o.amt)}
                    </div>
                    <div className="text-xs text-[#66687a] font-num" dir="ltr">
                      أجرة {formatIQD(o.fee)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
