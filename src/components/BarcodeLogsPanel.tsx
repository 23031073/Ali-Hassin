import React, { useMemo, useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import {
  formatDateTimeAr,
  type CourierDoc,
  type OrderDoc,
  type ScanAction,
  type ScanLogDoc,
  type ScanSource,
} from '../types';

interface BarcodeLogsPanelProps {
  orders: OrderDoc[];
  couriers: CourierDoc[];
  scanLogs: ScanLogDoc[];
}

type LogFilter = 'all' | 'ok' | 'duplicate' | 'not_found' | 'other';

const ACTION_META: Record<ScanAction, { label: string; color: string }> = {
  claimed: { label: 'تمت الإضافة', color: '#065f46' },
  received: { label: 'تم التحقق والإضافة', color: '#065f46' },
  duplicate: { label: 'مكرر', color: '#92400e' },
  settled: { label: 'مسوّى مسبقاً', color: '#92400e' },
  not_found: { label: 'غير موجود', color: '#991b1b' },
  other: { label: 'لمندوب آخر', color: '#991b1b' },
};

const SOURCE_LABELS: Record<ScanSource, string> = {
  camera: 'كاميرا',
  scanner: 'قارئ خارجي',
  manual: 'يدوي',
};

export function BarcodeLogsPanel({
  orders,
  couriers,
  scanLogs,
}: BarcodeLogsPanelProps) {
  const [filter, setFilter] = useState<LogFilter>('all');

  const stats = useMemo(() => {
    const addedByScanOrders = orders.filter((o) => o.addedByScan);
    const okCount = scanLogs.filter((l) => l.ok).length;
    const dupCount = scanLogs.filter(
      (l) => l.action === 'duplicate' || l.action === 'settled'
    ).length;
    const notFoundCount = scanLogs.filter((l) => l.action === 'not_found').length;
    const otherCount = scanLogs.filter((l) => l.action === 'other').length;

    const byCourier = couriers.map((c) => {
      const scannedOrders = addedByScanOrders.filter(
        (o) => o.scannedById === c.id || (!o.scannedById && o.cid === c.id)
      );
      const courierLogs = scanLogs.filter((l) => l.actorId === c.id);
      const failedAttempts = courierLogs.filter((l) => !l.ok).length;
      const lastScanAt = courierLogs[0]?.createdAt || scannedOrders[0]?.scannedAt || 0;
      return {
        id: c.id,
        name: c.name,
        scannedCount: scannedOrders.length,
        failedAttempts,
        lastScanAt,
      };
    });

    return {
      totalScannedOrders: addedByScanOrders.length,
      okCount,
      dupCount,
      notFoundCount,
      otherCount,
      byCourier,
    };
  }, [orders, couriers, scanLogs]);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return scanLogs.slice(0, 120);
    if (filter === 'ok') return scanLogs.filter((l) => l.ok).slice(0, 120);
    if (filter === 'duplicate') {
      return scanLogs
        .filter((l) => l.action === 'duplicate' || l.action === 'settled')
        .slice(0, 120);
    }
    if (filter === 'not_found') {
      return scanLogs.filter((l) => l.action === 'not_found').slice(0, 120);
    }
    return scanLogs.filter((l) => l.action === 'other').slice(0, 120);
  }, [scanLogs, filter]);

  const tabs: Array<{ k: LogFilter; label: string; count: number }> = [
    { k: 'all', label: 'الكل', count: scanLogs.length },
    { k: 'ok', label: 'ناجحة', count: stats.okCount },
    { k: 'duplicate', label: 'مكررة', count: stats.dupCount },
    { k: 'not_found', label: 'غير موجودة', count: stats.notFoundCount },
    { k: 'other', label: 'لمندوب آخر', count: stats.otherCount },
  ];

  return (
    <div className="bg-white border border-[#e7e8ee] rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ScanBarcode className="w-5 h-5 text-[#d40000]" />
          <h2 className="text-base font-bold text-[#14142b]">
            متابعة إدخال الطلبات بالباركود
          </h2>
        </div>
        <span className="text-xs text-[#66687a] font-num tabular-nums">
          إجمالي العمليات: {scanLogs.length}
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] p-3.5">
          <div className="font-num text-2xl font-extrabold text-[#14142b] tabular-nums">
            {stats.totalScannedOrders}
          </div>
          <div className="text-xs text-[#66687a] mt-0.5">طلبات مضافة بالباركود</div>
        </div>
        <div className="rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] p-3.5">
          <div className="font-num text-2xl font-extrabold text-[#065f46] tabular-nums">
            {stats.okCount}
          </div>
          <div className="text-xs text-[#065f46] mt-0.5">قراءات ناجحة</div>
        </div>
        <div className="rounded-xl bg-[#fffbeb] border border-[#fde68a] p-3.5">
          <div className="font-num text-2xl font-extrabold text-[#92400e] tabular-nums">
            {stats.dupCount}
          </div>
          <div className="text-xs text-[#92400e] mt-0.5">طلبات مكررة</div>
        </div>
        <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] p-3.5">
          <div className="font-num text-2xl font-extrabold text-[#991b1b] tabular-nums">
            {stats.notFoundCount + stats.otherCount}
          </div>
          <div className="text-xs text-[#991b1b] mt-0.5">تعذّر إضافتها</div>
        </div>
      </div>

      {/* Per-Courier Barcode Stats */}
      {stats.byCourier.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-[#66687a] mb-2">
            عدد الطلبات المضافة بالباركود لكل مندوب
          </h3>
          <div className="rounded-xl border border-[#e7e8ee] divide-y divide-[#e7e8ee] overflow-hidden">
            {stats.byCourier.map((c) => (
              <div
                key={c.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#14142b]">{c.name}</div>
                  {c.lastScanAt > 0 && (
                    <div className="text-[11px] text-[#66687a] font-num">
                      آخر قراءة: {formatDateTimeAr(c.lastScanAt)}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs font-num tabular-nums">
                  <span className="font-bold text-[#065f46]">
                    {c.scannedCount} مضاف
                  </span>
                  {c.failedAttempts > 0 && (
                    <span className="font-semibold text-[#991b1b]">
                      · {c.failedAttempts} متعذر/مكرر
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Full Scan Logs */}
      <div>
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {tabs.map((t) => {
            const active = filter === t.k;
            return (
              <button
                key={t.k}
                type="button"
                onClick={() => setFilter(t.k)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#14142b] border-[#14142b] text-white'
                    : 'bg-white border-[#e7e8ee] text-[#66687a] hover:bg-[#f7f7f9]'
                }`}
              >
                {t.label}{' '}
                <span className="font-num tabular-nums">({t.count})</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-[#e7e8ee] divide-y divide-[#e7e8ee] max-h-96 overflow-y-auto">
          {filteredLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#66687a]">
              لا توجد عمليات قراءة باركود مسجّلة في هذا الفلتر حالياً.
            </div>
          ) : (
            filteredLogs.map((log) => {
              const meta = ACTION_META[log.action] || {
                label: log.action,
                color: '#14142b',
              };
              return (
                <div
                  key={log.id}
                  className="px-4 py-3 flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-num font-bold text-[#14142b]" dir="ltr">
                        #{log.code}
                      </span>
                      <span className="font-bold" style={{ color: meta.color }}>
                        · {meta.label}
                      </span>
                      <span className="text-[#66687a]">
                        · {SOURCE_LABELS[log.source] || log.source}
                      </span>
                    </div>
                    <div className="text-[#66687a] mt-0.5">
                      {log.actorName} ({log.actorRole === 'manager' ? 'مدير' : 'مندوب'}) ·{' '}
                      {log.msg}
                    </div>
                  </div>
                  <div className="font-num text-[11px] text-[#66687a] shrink-0">
                    {formatDateTimeAr(log.createdAt)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
