import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowUpLeft,
  Bell,
  Download,
  Eye,
  FileSpreadsheet,
  Home,
  KeyRound,
  List,
  LogOut,
  Package,
  ScanBarcode,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { ApiError, apiRequest, setSessionToken } from './api';
import {
  dueOfOrder,
  FIELD_LIMITS,
  formatDateTimeAr,
  formatIQD,
  ORDER_STATUSES,
  orderTimestampMs,
  parseNumeric,
  STATUS_MAP,
  summarizeStatusDetail,
  UNSCANNED_META,
  type AppConfig,
  type AuthUser,
  type CompanyDoc,
  type CourierDoc,
  type FilterKey,
  type OrderDoc,
  type OrderStatusKey,
  type ScanApiResponse,
  type ScanLogDoc,
  type ScanSource,
} from './types';
import { AuthGate } from './components/AuthGate';
import { BarcodeOrderSection } from './components/BarcodeOrderSection';
import { BarcodeLogsPanel } from './components/BarcodeLogsPanel';
import { ExcelImportSheet } from './components/ExcelImportSheet';
import {
  OrderSheet,
  type CourierOption,
  type OrderSavePatch,
} from './components/OrderSheet';
import { SearchSheet } from './components/SearchSheet';
import { CouriersPanel } from './components/CouriersPanel';
import { CompaniesSection } from './components/CompaniesSection';

type TabName = 'home' | 'orders' | 'scan' | 'fin' | 'cour';

interface ServerDataResponse {
  cfg: AppConfig;
  orders: OrderDoc[];
  couriers: CourierDoc[];
  companies: CompanyDoc[];
  scanLogs: ScanLogDoc[];
  managerPasscodeManagedByEnv: boolean;
}

export default function App() {
  const [statusChecked, setStatusChecked] = useState(false);
  const [needsManagerSetup, setNeedsManagerSetup] = useState(false);
  const [managerPasscodeManagedByEnv, setManagerPasscodeManagedByEnv] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [previewAsCourier, setPreviewAsCourier] = useState(false);
  const [tab, setTab] = useState<TabName>('home');
  const [filter, setFilter] = useState<FilterKey>('');
  const [courierFilter, setCourierFilter] = useState<string>('');

  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [couriers, setCouriers] = useState<CourierDoc[]>([]);
  const [companies, setCompanies] = useState<CompanyDoc[]>([]);
  const [scanLogs, setScanLogs] = useState<ScanLogDoc[]>([]);
  const [cfg, setCfg] = useState<AppConfig>({ fee: 3000, ret: 0, updatedAt: 0 });
  const [feeInput, setFeeInput] = useState('3000');
  const [retInput, setRetInput] = useState('0');
  const [savingCfg, setSavingCfg] = useState(false);

  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<OrderDoc | null>(null);
  const [importState, setImportState] = useState<{ open: boolean; cid: string }>({
    open: false,
    cid: '',
  });

  const [toast, setToast] = useState('');
  const showToast = (msg: string) => setToast(msg);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Check whether manager passcode has been initialized yet
  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await apiRequest<{
        needsManagerSetup: boolean;
        managerPasscodeManagedByEnv: boolean;
      }>('/api/auth/status');
      setNeedsManagerSetup(res.needsManagerSetup);
      setManagerPasscodeManagedByEnv(res.managerPasscodeManagedByEnv);
    } catch {
      // Fallback safely
    } finally {
      setStatusChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const handleForceLogout = useCallback(
    async (notice?: string) => {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } catch {
        // ignore network error on logout
      }
      setSessionToken('');
      setUser(null);
      setPreviewAsCourier(false);
      setTab('home');
      setFilter('');
      setCourierFilter('');
      setOrders([]);
      setCouriers([]);
      setCompanies([]);
      setScanLogs([]);
      void checkAuthStatus();
      if (notice) showToast(notice);
    },
    [checkAuthStatus]
  );

  // Load scoped orders/couriers/cfg from server
  const fetchData = useCallback(
    async (syncInputs = false) => {
      if (!user) return;
      try {
        const res = await apiRequest<ServerDataResponse>('/api/data');
        const sorted = [...res.orders].sort(
          (a, b) => orderTimestampMs(b) - orderTimestampMs(a)
        );
        setOrders(sorted);
        setCouriers(res.couriers);
        setCompanies(Array.isArray(res.companies) ? res.companies : []);
        setScanLogs(Array.isArray(res.scanLogs) ? res.scanLogs : []);
        setCfg(res.cfg);
        setManagerPasscodeManagedByEnv(res.managerPasscodeManagedByEnv);
        if (syncInputs) {
          setFeeInput(String(res.cfg.fee ?? 3000));
          setRetInput(String(res.cfg.ret ?? 0));
        }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          await handleForceLogout(error.message);
        }
      }
    },
    [user, handleForceLogout]
  );

  useEffect(() => {
    if (!user) return;
    void fetchData(true);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchData(false);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [user, fetchData]);

  const isManager = user?.role === 'manager';
  const isManagerView = Boolean(isManager && !previewAsCourier);

  const courierNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of couriers) map[c.id] = c.name;
    return map;
  }, [couriers]);

  const resolveCourierName = (cid: string): string => {
    if (!cid) return 'غير موزّع';
    return courierNameMap[cid] || 'مندوب';
  };

  const courierOptions: CourierOption[] = useMemo(
    () =>
      couriers.map((c) => ({
        value: c.id,
        label: c.active ? c.name : `${c.name} (موقوف)`,
      })),
    [couriers]
  );

  const baseOrders = useMemo(() => {
    if (isManagerView) return orders;
    if (!user) return [];
    return orders.filter((o) => o.cid === user.id);
  }, [isManagerView, orders, user]);

  const countStatus = (k: OrderStatusKey) =>
    baseOrders.filter((o) => o.st === k && o.rc !== false).length;

  const unscannedCount = useMemo(
    () => baseOrders.filter((o) => o.rc === false).length,
    [baseOrders]
  );

  const deliverCount = countStatus('deliver');

  const totalDue = useMemo(
    () => baseOrders.reduce((sum, o) => sum + dueOfOrder(o, cfg), 0),
    [baseOrders, cfg]
  );

  const displayedOrders = useMemo(() => {
    let list = baseOrders;
    if (filter === 'unscanned') {
      list = list.filter((o) => o.rc === false);
    } else if (filter) {
      list = list.filter((o) => o.st === filter && o.rc !== false);
    }
    if (isManagerView && courierFilter) {
      list = list.filter((o) =>
        courierFilter === '_none' ? !o.cid : o.cid === courierFilter
      );
    }
    return list.slice(0, 300);
  }, [baseOrders, filter, isManagerView, courierFilter]);

  const courierFin = useMemo(() => {
    const mine = baseOrders;
    const unsettled = mine.filter((o) => !o.settled);
    return {
      due: mine.reduce((s, o) => s + dueOfOrder(o, cfg), 0),
      deliveredUnsettled: unsettled.filter((o) => o.st === 'delivered').length,
      collected: unsettled
        .filter((o) => o.st === 'delivered')
        .reduce((s, o) => s + (o.amt || 0), 0),
      settledFees: mine
        .filter((o) => o.settled && o.st === 'delivered')
        .reduce((s, o) => s + (o.fee || 0), 0),
    };
  }, [baseOrders, cfg]);

  const openFilteredOrders = (f: FilterKey, cidOverride?: string) => {
    setFilter(f);
    if (cidOverride !== undefined) setCourierFilter(cidOverride);
    setTab('orders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Mutation handlers
  const handleScanCode = async (
    code: string,
    source: ScanSource = 'manual'
  ): Promise<ScanApiResponse> => {
    try {
      const res = await apiRequest<ScanApiResponse>('/api/orders/scan', {
        method: 'POST',
        body: JSON.stringify({ code, source }),
      });
      showToast(res.msg);
      await fetchData(false);
      return res;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذّر مسح الباركود.';
      showToast(msg);
      return { ok: false, action: 'not_found', msg };
    }
  };

  const handleSaveOrder = async (order: OrderDoc, patch: OrderSavePatch) => {
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(order.code)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast(patch.st ? `تم الحفظ: ${STATUS_MAP[patch.st]?.t || patch.st}` : 'تم حفظ التعديلات');
      await fetchData(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذّر حفظ التعديلات';
      showToast(msg);
      throw error;
    }
  };

  const handleClaimOrder = async (order: OrderDoc) => {
    const res = await handleScanCode(order.code, 'manual');
    if (!res.ok) showToast(res.msg);
  };

  const handleDeleteOrder = async (order: OrderDoc) => {
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(order.code)}`, {
        method: 'DELETE',
      });
      showToast(`تم حذف الطلب #${order.code}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر حذف الطلب');
    }
  };

  const handleImportOrders = async (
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
  ): Promise<{ added: number; skipped: number }> => {
    const res = await apiRequest<{ added: number; skipped: number }>(
      '/api/orders/import',
      {
        method: 'POST',
        body: JSON.stringify({ rows }),
      }
    );
    showToast(
      `تمت إضافة ${res.added} طلب${res.skipped ? ` وتخطي ${res.skipped} مكرر` : ''}`
    );
    await fetchData(false);
    return res;
  };

  const handleExportExcel = () => {
    const exportRows = displayedOrders.map((o) => ({
      الباركود: o.code,
      الحالة: o.rc === false ? 'لم تُمسح بعد' : STATUS_MAP[o.st]?.t || o.st,
      'تفاصيل الحالة': summarizeStatusDetail(o),
      المندوب: resolveCourierName(o.cid),
      الزبون: o.cust || '',
      الهاتف: o.phone || '',
      العنوان: o.addr || '',
      'عدد القطع': o.pieces ?? '',
      'تفاصيل المنتجات': o.products || '',
      المبلغ: o.amt || 0,
      'المبلغ الأصلي': o.originalAmt ?? o.amt ?? 0,
      الأجرة: o.fee || 0,
      'القطع الراجعة': o.statusDetails?.returnedPieces ?? '',
      'المبلغ المستلم': o.statusDetails?.collectedAmount ?? '',
      'التحويل إلى': o.statusDetails?.transferTo ?? '',
      مسوّى: o.settled ? 'نعم' : 'لا',
      ملاحظة: o.note || '',
      'أُضيف بالباركود بواسطة': o.scannedBy || '',
      'تاريخ الإضافة بالباركود': formatDateTimeAr(o.scannedAt),
      'آخر تحديث بواسطة': o.statusDetails?.updatedBy || '',
      'تاريخ التحديث': formatDateTimeAr(o.statusDetails?.updatedAt ?? o.updatedAt),
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'الطلبات');
    XLSX.writeFile(wb, `zaman-orders-${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('تم تصدير ملف الإكسل');
  };

  const handleSaveCfg = async () => {
    setSavingCfg(true);
    try {
      const fee = Math.min(FIELD_LIMITS.feeMax, parseNumeric(feeInput));
      const ret = Math.min(FIELD_LIMITS.feeMax, parseNumeric(retInput));
      const res = await apiRequest<{ cfg: AppConfig }>('/api/cfg', {
        method: 'PUT',
        body: JSON.stringify({ fee, ret }),
      });
      setCfg(res.cfg);
      showToast('تم حفظ إعدادات الأجور');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر حفظ الإعدادات');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleChangeManagerPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPass.trim() || newPass.trim().length < FIELD_LIMITS.passcodeMin) {
      showToast('أدخل الرمز الحالي ورمزاً جديداً (4 أحرف/أرقام على الأقل).');
      return;
    }
    setSavingPass(true);
    try {
      await apiRequest('/api/auth/manager-passcode', {
        method: 'PUT',
        body: JSON.stringify({
          currentPasscode: currentPass.trim(),
          newPasscode: newPass.trim(),
        }),
      });
      setCurrentPass('');
      setNewPass('');
      showToast('تم تغيير رمز المدير بنجاح');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر تغيير الرمز');
    } finally {
      setSavingPass(false);
    }
  };

  const handleCreateCourier = async (payload: {
    name: string;
    phone: string;
    username: string;
    passcode: string;
  }) => {
    try {
      await apiRequest('/api/couriers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast(`تم إنشاء حساب ${payload.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر إنشاء الحساب');
      throw error;
    }
  };

  const handleToggleCourierActive = async (c: CourierDoc) => {
    try {
      await apiRequest(`/api/couriers/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !c.active }),
      });
      showToast(!c.active ? `تم تفعيل حساب ${c.name}` : `تم إيقاف حساب ${c.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر تعديل حالة الحساب');
    }
  };

  const handleResetCourierPasscode = async (c: CourierDoc, newPasscode: string) => {
    try {
      await apiRequest(`/api/couriers/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ passcode: newPasscode }),
      });
      showToast(`تم تحديث رمز ${c.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر تحديث الرمز');
      throw error;
    }
  };

  const handleDeleteCourier = async (c: CourierDoc) => {
    try {
      await apiRequest(`/api/couriers/${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
      });
      showToast(`تم حذف حساب ${c.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر حذف الحساب');
    }
  };

  const handleSettleCourier = async (id: string) => {
    try {
      const res = await apiRequest<{ settledCount: number }>(
        `/api/couriers/${encodeURIComponent(id)}/settle`,
        { method: 'POST' }
      );
      showToast(
        res.settledCount
          ? `تمت تسوية ${res.settledCount} طلب`
          : 'لا توجد طلبات مستحقة للتسوية'
      );
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّرت التسوية');
    }
  };

  const handleCreateCompany = async (payload: {
    name: string;
    ordersCount: number;
    amount: number;
    note: string;
  }) => {
    try {
      await apiRequest('/api/companies', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast(`تمت إضافة شركة ${payload.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّرت إضافة الشركة');
      throw error;
    }
  };

  const handleUpdateCompany = async (
    id: string,
    payload: { name: string; ordersCount: number; amount: number; note: string }
  ) => {
    try {
      await apiRequest(`/api/companies/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('تم تحديث بيانات الشركة');
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر تحديث الشركة');
      throw error;
    }
  };

  const handleDeleteCompany = async (company: CompanyDoc) => {
    try {
      await apiRequest(`/api/companies/${encodeURIComponent(company.id)}`, {
        method: 'DELETE',
      });
      showToast(`تم حذف شركة ${company.name}`);
      await fetchData(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذّر حذف الشركة');
    }
  };

  if (!statusChecked) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6" dir="rtl">
        <div className="text-center">
          <div className="text-2xl font-extrabold text-[#d40000] mb-1">زمن للطلبات</div>
          <p className="text-sm text-[#66687a]">جارٍ التحميل...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        needsManagerSetup={needsManagerSetup}
        onAuthenticated={(u) => {
          setUser(u);
          setNeedsManagerSetup(false);
          setTab('home');
          showToast(u.role === 'manager' ? 'مرحباً بك في نسخة المدير' : `مرحباً ${u.name}`);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white text-[#14142b] flex flex-col" dir="rtl">
      {/* Crisp White Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#e7e8ee] pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setFilter('');
              setTab('home');
            }}
            className="text-xl font-extrabold text-[#d40000] whitespace-nowrap shrink-0 cursor-pointer"
          >
            زمن للطلبات
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setFilter('');
                setTab('home');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                tab === 'home'
                  ? 'text-[#d40000] border-[#d40000] font-semibold'
                  : 'text-[#66687a] border-transparent hover:text-[#14142b]'
              }`}
            >
              الرئيسية
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                tab === 'orders'
                  ? 'text-[#d40000] border-[#d40000] font-semibold'
                  : 'text-[#66687a] border-transparent hover:text-[#14142b]'
              }`}
            >
              الطلبات ({baseOrders.length})
            </button>
            {isManagerView ? (
              <button
                type="button"
                onClick={() => setTab('cour')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  tab === 'cour'
                    ? 'text-[#d40000] border-[#d40000] font-semibold'
                    : 'text-[#66687a] border-transparent hover:text-[#14142b]'
                }`}
              >
                المناديب والإعدادات
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTab('fin')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  tab === 'fin'
                    ? 'text-[#d40000] border-[#d40000] font-semibold'
                    : 'text-[#66687a] border-transparent hover:text-[#14142b]'
                }`}
              >
                ملخصي المالي
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="بحث"
              className="w-10 h-10 rounded-xl bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            {isManagerView && (
              <button
                type="button"
                onClick={() => setImportState({ open: true, cid: '' })}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 sm:px-3.5 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] text-xs font-semibold hover:bg-[#e7e8ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#10a37f]" />
                <span className="hidden sm:inline">رفع إكسل</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'scan'
                  ? 'bg-[#b30000] text-white'
                  : 'bg-[#d40000] text-white hover:bg-[#b30000]'
              }`}
            >
              <ScanBarcode className="w-4 h-4" />
              إضافة طلب بالباركود
            </button>
            {isManager && (
              <button
                type="button"
                onClick={() => {
                  setPreviewAsCourier((v) => !v);
                  setTab('home');
                  setFilter('');
                }}
                aria-label="تبديل المعاينة"
                title={previewAsCourier ? 'العودة لنسخة المدير' : 'معاينة نسخة المندوب'}
                className="w-10 h-10 rounded-xl bg-[#f7f7f9] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleForceLogout()}
              aria-label="قفل / خروج"
              title="قفل / تسجيل الخروج"
              className="w-10 h-10 rounded-xl bg-[#f7f7f9] text-[#66687a] flex items-center justify-center hover:text-[#d40000] hover:bg-[#fff1f1] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-28 md:pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5 text-xs text-[#66687a]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#14142b]">
              {isManagerView ? 'نسخة المدير' : 'نسخة المندوب'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{isManagerView ? 'محمية برمز المدير' : user.name}</span>
            {previewAsCourier && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewAsCourier(false);
                    setTab('home');
                  }}
                  className="text-[#d40000] font-semibold hover:underline cursor-pointer"
                >
                  العودة للمدير
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={() => openFilteredOrders('')}
              className="inline-flex items-center gap-1 text-[#14142b] font-medium cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="font-num tabular-nums">{baseOrders.length}</span>
            </button>
            <button
              type="button"
              onClick={() => openFilteredOrders('deliver')}
              className="inline-flex items-center gap-1 text-[#d40000] font-medium cursor-pointer"
            >
              <Package className="w-3.5 h-3.5" />
              <span className="font-num tabular-nums">{deliverCount}</span>
            </button>
          </div>
        </div>

        {/* HOME */}
        {tab === 'home' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTab('scan');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#d40000] text-white text-sm font-bold hover:bg-[#b30000] transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4" />
                إضافة طلب بالباركود
              </button>
              {isManagerView && (
                <>
                  <button
                    type="button"
                    onClick={() => setImportState({ open: true, cid: '' })}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10a37f] text-white text-sm font-semibold hover:bg-[#0d8a6c] transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    رفع طلبات إكسل
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('cour')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] text-sm font-semibold hover:bg-[#e7e8ee] transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    إدارة حسابات المناديب ({couriers.length})
                  </button>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              <button
                type="button"
                onClick={() => openFilteredOrders('deliver')}
                className="bg-white border border-[#e7e8ee] rounded-2xl p-6 flex items-center justify-between gap-4 text-right hover:border-[#d40000]/40 transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-5xl sm:text-6xl font-extrabold text-[#d40000] font-num tabular-nums leading-none">
                    {deliverCount}
                  </div>
                  <div className="text-base font-medium text-[#66687a] mt-2">
                    {isManagerView ? 'قيد التسليم (كل المناديب)' : 'قيد التسليم'}
                  </div>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-[#f7f7f9] text-[#14142b] flex items-center justify-center shrink-0">
                  <ArrowUpLeft className="w-6 h-6" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab(isManagerView ? 'cour' : 'fin')}
                className="bg-white border border-[#e7e8ee] rounded-2xl p-6 flex items-center justify-between gap-4 text-right hover:border-[#14142b]/25 transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-sm font-medium text-[#66687a] mb-2">
                    {isManagerView
                      ? 'القسم المالي · مستحقات المناديب'
                      : 'القسم المالي · أجرتي المستحقة'}
                  </div>
                  <div
                    className="text-3xl sm:text-4xl font-extrabold text-[#14142b] font-num tabular-nums leading-tight"
                    dir="ltr"
                  >
                    {formatIQD(totalDue)}{' '}
                    <span className="text-base font-semibold text-[#66687a]">IQD</span>
                  </div>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-[#f7f7f9] text-[#14142b] flex items-center justify-center shrink-0">
                  <ArrowUpLeft className="w-6 h-6" />
                </div>
              </button>
            </div>

            {unscannedCount > 0 && (
              <button
                type="button"
                onClick={() => openFilteredOrders('unscanned')}
                className="w-full bg-[#fff7ed] border border-[#fed7aa] rounded-2xl px-5 py-4 flex items-center justify-between gap-3 text-right hover:bg-[#ffedd5] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="font-num text-2xl font-extrabold text-[#ea580c] tabular-nums">
                    {unscannedCount}
                  </span>
                  <span className="text-sm sm:text-base font-semibold text-[#9a3412]">
                    طلب لم يُمسح بعد بالباركود
                  </span>
                </div>
                <ArrowUpLeft className="w-5 h-5 text-[#9a3412] shrink-0" />
              </button>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {ORDER_STATUSES.map((s) => {
                const count = countStatus(s.k);
                const isZero = count === 0;
                return (
                  <button
                    key={s.k}
                    type="button"
                    onClick={() => openFilteredOrders(s.k)}
                    style={
                      isZero
                        ? undefined
                        : { backgroundColor: s.c, borderColor: s.c, color: '#ffffff' }
                    }
                    className={`rounded-2xl border p-4 sm:p-5 min-h-[104px] flex flex-col justify-between text-right transition-transform active:scale-[0.98] cursor-pointer ${
                      isZero
                        ? 'bg-white border-[#e7e8ee] text-[#66687a] hover:bg-[#f7f7f9]'
                        : 'hover:opacity-95'
                    }`}
                  >
                    <div
                      className={`text-3xl sm:text-4xl font-bold font-num tabular-nums leading-none text-left ${
                        isZero ? 'text-[#a1a4b5]' : 'text-white'
                      }`}
                      dir="ltr"
                    >
                      {count}
                    </div>
                    <div className="text-sm font-semibold mt-3 leading-snug">{s.t}</div>
                  </button>
                );
              })}
            </div>

            {isManagerView && (
              <CompaniesSection
                companies={companies}
                onCreate={handleCreateCompany}
                onUpdate={handleUpdateCompany}
                onDelete={handleDeleteCompany}
                onNotify={showToast}
              />
            )}
          </div>
        )}

        {/* ORDERS */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#14142b]">
                  {filter === 'unscanned'
                    ? UNSCANNED_META.t
                    : filter
                    ? STATUS_MAP[filter]?.t
                    : 'كل الطلبات'}
                </h2>
                <p className="text-xs text-[#66687a] font-num tabular-nums">
                  {displayedOrders.length} طلب
                </p>
              </div>
              <div className="flex items-center gap-2">
                {filter && (
                  <button
                    type="button"
                    onClick={() => setFilter('')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#f7f7f9] text-[#d40000] text-xs font-semibold hover:bg-[#fff1f1] transition-colors cursor-pointer"
                  >
                    عرض الكل
                  </button>
                )}
                {isManagerView && (
                  <button
                    type="button"
                    onClick={() => setImportState({ open: true, cid: courierFilter === '_none' ? '' : courierFilter })}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#10a37f] text-white text-xs font-semibold hover:bg-[#0d8a6c] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    رفع إكسل
                  </button>
                )}
                {isManagerView && displayedOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#e7e8ee] text-[#14142b] text-xs font-semibold hover:bg-[#f7f7f9] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    تصدير
                  </button>
                )}
              </div>
            </div>

            {isManagerView && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={courierFilter}
                  onChange={(e) => setCourierFilter(e.target.value)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
                >
                  <option value="">كل المناديب</option>
                  <option value="_none">غير موزّع</option>
                  {courierOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as FilterKey)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
                >
                  <option value="">كل الحالات</option>
                  <option value="unscanned">لم تُمسح بعد</option>
                  <option value="deliver">قيد التسليم</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s.k} value={s.k}>
                      {s.t}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="bg-white border border-[#e7e8ee] rounded-2xl overflow-hidden divide-y divide-[#e7e8ee]">
              {displayedOrders.length === 0 ? (
                <div className="py-12 px-4 text-center text-sm text-[#66687a]">
                  لا توجد طلبات مطابقة حالياً. ارفع ملف إكسل أو امسح باركود جديد.
                </div>
              ) : (
                displayedOrders.map((o) => {
                  const s = STATUS_MAP[o.st];
                  const statusLabel = o.rc === false ? 'لم تُمسح' : s?.t || o.st;
                  const statusColor = o.rc === false ? '#9a3412' : s?.text || '#14142b';
                  const detailSummary = summarizeStatusDetail(o);
                  return (
                    <button
                      key={o.code}
                      type="button"
                      onClick={() => setSelectedOrder(o)}
                      className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-right hover:bg-[#f7f7f9] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-num font-bold text-sm text-[#14142b]" dir="ltr">
                            #{o.code}
                          </span>
                          <span className="text-xs font-semibold" style={{ color: statusColor }}>
                            {statusLabel}
                          </span>
                          {o.settled && (
                            <span className="text-xs font-medium text-[#065f46]">· مسوّى</span>
                          )}
                        </div>
                        <div className="text-xs text-[#66687a] truncate mt-1">
                          {[
                            o.cust || '',
                            detailSummary,
                            !o.cust && !detailSummary ? o.note || '' : '',
                            isManagerView ? resolveCourierName(o.cid) : '',
                            isManagerView && o.xl === false ? 'خارج الإكسل' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'بدون تفاصيل إضافية'}
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div
                          className="font-num font-bold text-sm text-[#14142b] tabular-nums"
                          dir="ltr"
                        >
                          {formatIQD(o.amt)}
                        </div>
                        {o.originalAmt !== undefined && o.originalAmt !== o.amt && (
                          <div
                            className="font-num text-[11px] text-[#66687a] line-through tabular-nums"
                            dir="ltr"
                          >
                            {formatIQD(o.originalAmt)}
                          </div>
                        )}
                        <div className="font-num text-xs text-[#66687a] tabular-nums" dir="ltr">
                          أجرة {formatIQD(o.fee)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* BARCODE ORDER SCANNER SECTION */}
        {tab === 'scan' && (
          <BarcodeOrderSection
            isManagerView={isManagerView}
            onScanCode={handleScanCode}
            onOpenOrder={(o) => setSelectedOrder(o)}
          />
        )}

        {/* COURIER FINANCIAL */}
        {tab === 'fin' && !isManagerView && (
          <div className="max-w-xl mx-auto space-y-4">
            <h2 className="text-lg font-bold text-[#14142b]">ملخصي المالي</h2>
            <div className="bg-white border border-[#e7e8ee] rounded-2xl divide-y divide-[#e7e8ee] px-5">
              <div className="py-5 flex items-center justify-between gap-4">
                <span className="text-sm font-semibold text-[#14142b]">أجرتي المستحقة</span>
                <span
                  className="font-num text-2xl font-extrabold text-[#065f46] tabular-nums"
                  dir="ltr"
                >
                  {formatIQD(courierFin.due)} IQD
                </span>
              </div>
              <div className="py-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-[#66687a]">طلبات واصلة غير مسوّاة</span>
                <span className="font-num font-bold text-[#14142b] tabular-nums">
                  {courierFin.deliveredUnsettled}
                </span>
              </div>
              <div className="py-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-[#66687a]">مبالغ محصّلة عليّ تسليمها للشركة</span>
                <span className="font-num font-bold text-[#14142b] tabular-nums" dir="ltr">
                  {formatIQD(courierFin.collected)} IQD
                </span>
              </div>
              <div className="py-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-[#66687a]">أجور سُوّيت لي سابقاً</span>
                <span className="font-num font-bold text-[#14142b] tabular-nums" dir="ltr">
                  {formatIQD(courierFin.settledFees)} IQD
                </span>
              </div>
            </div>
          </div>
        )}

        {/* MANAGER COURIERS & SETTINGS */}
        {tab === 'cour' && isManagerView && (
          <div className="space-y-6">
            <div className="bg-white border border-[#e7e8ee] rounded-2xl p-5">
              <h2 className="text-base font-bold text-[#14142b] mb-4">إعدادات الأجور</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-[#66687a] mb-1">
                    أجرة المندوب لكل طلب واصل (IQD)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={feeInput}
                    onChange={(e) => setFeeInput(e.target.value)}
                    dir="ltr"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#66687a] mb-1">
                    أجرة المندوب عن الراجع (IQD)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={retInput}
                    onChange={(e) => setRetInput(e.target.value)}
                    dir="ltr"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() => void handleSaveCfg()}
                  className="min-h-[44px] px-6 rounded-xl bg-[#14142b] text-white text-sm font-semibold hover:bg-[#2a2a48] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {savingCfg ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
                </button>
              </div>
            </div>

            <BarcodeLogsPanel
              orders={orders}
              couriers={couriers}
              scanLogs={scanLogs}
            />

            <CouriersPanel
              couriers={couriers}
              orders={orders}
              cfg={cfg}
              onCreateCourier={handleCreateCourier}
              onToggleCourierActive={handleToggleCourierActive}
              onResetCourierPasscode={handleResetCourierPasscode}
              onDeleteCourier={handleDeleteCourier}
              onSettleCourier={handleSettleCourier}
              onOpenImport={(cid) => setImportState({ open: true, cid })}
              onFilterUnscanned={(cid) => openFilteredOrders('unscanned', cid)}
              onNotify={showToast}
            />

            {!managerPasscodeManagedByEnv && (
              <form
                onSubmit={(e) => void handleChangeManagerPasscode(e)}
                className="bg-white border border-[#e7e8ee] rounded-2xl p-5"
              >
                <div className="flex items-center gap-2 mb-4">
                  <KeyRound className="w-4 h-4 text-[#d40000]" />
                  <h2 className="text-base font-bold text-[#14142b]">تغيير رمز المدير</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-[#66687a] mb-1">
                      الرمز الحالي
                    </label>
                    <input
                      type="password"
                      value={currentPass}
                      onChange={(e) => setCurrentPass(e.target.value)}
                      dir="ltr"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#66687a] mb-1">
                      الرمز الجديد
                    </label>
                    <input
                      type="password"
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      dir="ltr"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="min-h-[44px] px-6 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] text-sm font-semibold hover:bg-[#e7e8ee] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {savingPass ? 'جارٍ التحديث...' : 'تحديث الرمز'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#e7e8ee] pb-safe">
        <div className="max-w-md mx-auto grid grid-cols-4 items-center px-2 pt-2">
          <button
            type="button"
            onClick={() => {
              setFilter('');
              setTab('home');
            }}
            className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium cursor-pointer ${
              tab === 'home' ? 'text-[#d40000]' : 'text-[#66687a]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>الرئيسية</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium cursor-pointer ${
              tab === 'orders' ? 'text-[#d40000]' : 'text-[#66687a]'
            }`}
          >
            <List className="w-5 h-5" />
            <span>الطلبات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('scan');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-semibold cursor-pointer ${
              tab === 'scan' ? 'text-[#d40000]' : 'text-[#14142b]'
            }`}
          >
            <ScanBarcode className="w-5 h-5" />
            <span>بالباركود</span>
          </button>

          {isManagerView ? (
            <button
              type="button"
              onClick={() => setTab('cour')}
              className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium cursor-pointer ${
                tab === 'cour' ? 'text-[#d40000]' : 'text-[#66687a]'
              }`}
            >
              <Users className="w-5 h-5" />
              <span>المناديب</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setTab('fin')}
              className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium cursor-pointer ${
                tab === 'fin' ? 'text-[#d40000]' : 'text-[#66687a]'
              }`}
            >
              <Wallet className="w-5 h-5" />
              <span>المالية</span>
            </button>
          )}
        </div>
      </nav>

      {/* Modals */}
      <SearchSheet
        open={searchOpen}
        orders={baseOrders}
        isManagerView={isManagerView}
        resolveCourierName={resolveCourierName}
        onClose={() => setSearchOpen(false)}
        onSelectOrder={(o) => setSelectedOrder(o)}
      />

      <OrderSheet
        order={selectedOrder}
        isManagerView={isManagerView}
        currentUid={user.id}
        courierOptions={courierOptions}
        onClose={() => setSelectedOrder(null)}
        onSave={handleSaveOrder}
        onClaim={handleClaimOrder}
        onDelete={handleDeleteOrder}
      />

      <ExcelImportSheet
        open={importState.open}
        initialCid={importState.cid}
        couriers={couriers}
        existingCodes={new Set(orders.map((o) => o.code))}
        cfg={cfg}
        onClose={() => setImportState({ open: false, cid: '' })}
        onImport={handleImportOrders}
      />

      {toast && (
        <div
          role="status"
          className="toast-enter fixed top-5 left-1/2 -translate-x-1/2 z-[60] bg-[#14142b] text-white px-5 py-2.5 rounded-full text-sm font-medium shadow-lg max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
