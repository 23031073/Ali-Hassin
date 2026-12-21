import React, { useState } from 'react';
import {
  Copy,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  UserPlus,
} from 'lucide-react';
import {
  dueOfOrder,
  FIELD_LIMITS,
  formatIQD,
  generateSimplePasscode,
  generateUsername,
  type AppConfig,
  type CourierDoc,
  type OrderDoc,
} from '../types';

interface CouriersPanelProps {
  couriers: CourierDoc[];
  orders: OrderDoc[];
  cfg: AppConfig;
  onCreateCourier: (payload: {
    name: string;
    phone: string;
    username: string;
    passcode: string;
  }) => Promise<void>;
  onToggleCourierActive: (courier: CourierDoc) => Promise<void>;
  onResetCourierPasscode: (courier: CourierDoc, newPasscode: string) => Promise<void>;
  onDeleteCourier: (courier: CourierDoc) => Promise<void>;
  onSettleCourier: (id: string) => Promise<void>;
  onOpenImport: (cid: string) => void;
  onFilterUnscanned: (cid: string) => void;
  onNotify: (msg: string) => void;
}

export function CouriersPanel({
  couriers,
  orders,
  cfg,
  onCreateCourier,
  onToggleCourierActive,
  onResetCourierPasscode,
  onDeleteCourier,
  onSettleCourier,
  onOpenImport,
  onFilterUnscanned,
  onNotify,
}: CouriersPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState(() => generateUsername());
  const [passcode, setPasscode] = useState(() => generateSimplePasscode());
  const [creating, setCreating] = useState(false);

  const [lastCreatedCard, setLastCreatedCard] = useState<{
    name: string;
    username: string;
    passcode: string;
  } | null>(null);

  const [settleArmed, setSettleArmed] = useState<string | null>(null);
  const [deleteArmed, setDeleteArmed] = useState<string | null>(null);
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPass, setResetPass] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(label);
    } catch {
      onNotify('تعذّر النسخ التلقائي.');
    }
  };

  const buildShareText = (n: string, u: string, p: string) => {
    const appUrl = window.location.origin;
    return `مرحباً ${n}\nتم إنشاء حسابك في تطبيق زمن للطلبات.\nالرابط: ${appUrl}\nاسم الدخول: ${u}\nالرمز السري: ${p}`;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, FIELD_LIMITS.nameMax);
    const cleanUser = username.trim().toLowerCase();
    const cleanPass = passcode.trim();
    if (!cleanName || cleanUser.length < 2 || cleanPass.length < FIELD_LIMITS.passcodeMin) {
      onNotify('تأكد من الاسم واسم الدخول والرمز السري (4 أحرف/أرقام على الأقل).');
      return;
    }

    setCreating(true);
    try {
      await onCreateCourier({
        name: cleanName,
        phone: phone.trim().slice(0, FIELD_LIMITS.phoneMax),
        username: cleanUser,
        passcode: cleanPass,
      });
      setLastCreatedCard({ name: cleanName, username: cleanUser, passcode: cleanPass });
      setName('');
      setPhone('');
      setUsername(generateUsername());
      setPasscode(generateSimplePasscode());
      setShowForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleSettleClick = async (id: string) => {
    if (settleArmed !== id) {
      setSettleArmed(id);
      window.setTimeout(() => setSettleArmed((prev) => (prev === id ? null : prev)), 3200);
      return;
    }
    setSettleArmed(null);
    setBusyId(id);
    try {
      await onSettleCourier(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteClick = async (c: CourierDoc) => {
    if (deleteArmed !== c.id) {
      setDeleteArmed(c.id);
      window.setTimeout(() => setDeleteArmed((prev) => (prev === c.id ? null : prev)), 3200);
      return;
    }
    setDeleteArmed(null);
    await onDeleteCourier(c);
  };

  const handleResetSubmit = async (c: CourierDoc) => {
    const clean = resetPass.trim();
    if (clean.length < FIELD_LIMITS.passcodeMin) {
      onNotify('الرمز الجديد يجب أن يكون 4 أحرف أو أرقام على الأقل.');
      return;
    }
    setBusyId(c.id);
    try {
      await onResetCourierPasscode(c, clean);
      setLastCreatedCard({ name: c.name, username: c.username, passcode: clean });
      setResetId(null);
      setResetPass('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Create Form */}
      <div className="bg-white border border-[#e7e8ee] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#14142b]">حسابات المناديب</h3>
            <p className="text-xs text-[#66687a] mt-0.5">
              أنشئ اسم دخول ورمز سري خاص لكل مندوب ليفتح نسخته المقفولة.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenImport('')}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] text-xs font-semibold hover:bg-[#e7e8ee] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#10a37f]" />
              رفع إكسل
            </button>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#d40000] text-white text-xs font-semibold hover:bg-[#b30000] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {showForm ? 'إغلاق' : 'إضافة مندوب'}
            </button>
          </div>
        </div>

        {showForm && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="mt-5 pt-5 border-t border-[#e7e8ee] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  اسم المندوب (إجباري)
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: علي حسن"
                  required
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  رقم الهاتف (اختياري)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0770..."
                  dir="ltr"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  اسم الدخول للمندوب (إنجليزي/أرقام)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase())}
                    dir="ltr"
                    required
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                  />
                  <button
                    type="button"
                    onClick={() => setUsername(generateUsername())}
                    aria-label="توليد اسم دخول"
                    className="w-11 min-h-[44px] rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66687a] mb-1">
                  الرمز السري للمندوب
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    dir="ltr"
                    required
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm tracking-wider focus:outline-none focus:border-[#d40000]"
                  />
                  <button
                    type="button"
                    onClick={() => setPasscode(generateSimplePasscode())}
                    aria-label="توليد رمز سري"
                    className="w-11 min-h-[44px] rounded-xl bg-[#f7f7f9] border border-[#e7e8ee] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'جارٍ الإنشاء...' : 'إنشاء حساب المندوب'}
            </button>
          </form>
        )}
      </div>

      {/* Just-Created Credential Card for Easy Sharing */}
      {lastCreatedCard && (
        <div className="bg-[#ecfdf5] border border-[#a7f3d0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#065f46] space-y-0.5">
            <div className="font-bold">بيانات دخول {lastCreatedCard.name} (تظهر مرة واحدة للنسخ)</div>
            <div className="font-num text-xs" dir="ltr">
              Username: {lastCreatedCard.username} · Passcode: {lastCreatedCard.passcode}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void copyText(
                  buildShareText(
                    lastCreatedCard.name,
                    lastCreatedCard.username,
                    lastCreatedCard.passcode
                  ),
                  'تم نسخ بيانات الدخول لإرسالها للمندوب'
                )
              }
              className="min-h-[38px] px-3.5 rounded-xl bg-[#065f46] text-white text-xs font-semibold hover:bg-[#047857] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              نسخ للمندوب
            </button>
            <button
              type="button"
              onClick={() => setLastCreatedCard(null)}
              className="min-h-[38px] px-3 rounded-xl bg-white text-[#065f46] text-xs font-semibold border border-[#a7f3d0] cursor-pointer"
            >
              إخفاء
            </button>
          </div>
        </div>
      )}

      {/* Courier List */}
      {couriers.length === 0 ? (
        <div className="bg-white border border-[#e7e8ee] rounded-2xl py-10 px-4 text-center text-sm text-[#66687a]">
          لا يوجد مناديب بعد. اضغط «إضافة مندوب» لإنشاء اسم دخول ورمز سري لكل مندوب.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {couriers.map((c) => {
            const mine = orders.filter((o) => o.cid === c.id);
            const unsettledDelivered = mine.filter(
              (o) => !o.settled && o.st === 'delivered'
            );
            const deliverCount = mine.filter(
              (o) => o.st === 'deliver' && o.rc !== false
            ).length;
            const unscannedCount = mine.filter((o) => o.rc === false).length;
            const excelCount = mine.filter((o) => o.xl).length;
            const collectedCash = unsettledDelivered.reduce((s, o) => s + (o.amt || 0), 0);
            const totalDue = mine.reduce((s, o) => s + dueOfOrder(o, cfg), 0);

            return (
              <div
                key={c.id}
                className="bg-white border border-[#e7e8ee] rounded-2xl p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#14142b] truncate">{c.name}</div>
                    <div className="text-xs text-[#66687a] mt-0.5 font-num truncate" dir="ltr">
                      {[c.username, c.phone].filter(Boolean).join(' · ')}
                    </div>
                    <div className="text-xs font-medium mt-1">
                      <span className={c.active ? 'text-[#065f46]' : 'text-[#991b1b]'}>
                        {c.active ? 'الحساب مفعّل' : 'الحساب موقوف'}
                      </span>
                      <span className="text-[#66687a]"> · </span>
                      <span className="text-[#d40000] font-num tabular-nums">
                        {deliverCount} قيد التسليم
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleCourierActive(c)}
                    className={`shrink-0 min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                      c.active
                        ? 'bg-white border-[#e7e8ee] text-[#991b1b] hover:bg-[#fef2f2]'
                        : 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46] hover:bg-[#d1fae5]'
                    }`}
                  >
                    {c.active ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        إيقاف
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        تفعيل
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs py-3 border-y border-[#e7e8ee]">
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">كل الطلبات</span>
                    <span className="font-num font-semibold text-[#14142b] tabular-nums">
                      {mine.length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">واصلة غير مسوّاة</span>
                    <span className="font-num font-semibold text-[#14142b] tabular-nums">
                      {unsettledDelivered.length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">مبالغ عنده</span>
                    <span className="font-num font-semibold text-[#14142b] tabular-nums" dir="ltr">
                      {formatIQD(collectedCash)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">أجرته المستحقة</span>
                    <span className="font-num font-bold text-[#065f46] tabular-nums" dir="ltr">
                      {formatIQD(totalDue)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">في الإكسل</span>
                    <span className="font-num font-semibold text-[#14142b] tabular-nums">
                      {excelCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#66687a]">لم تُمسح</span>
                    <span className="font-num font-semibold text-[#ea580c] tabular-nums">
                      {unscannedCount}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenImport(c.id)}
                    className="min-h-[42px] px-3 rounded-xl bg-[#d40000] text-white text-xs font-semibold hover:bg-[#b30000] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    رفع إكسل
                  </button>
                  <button
                    type="button"
                    onClick={() => onFilterUnscanned(c.id)}
                    className="min-h-[42px] px-3 rounded-xl bg-[#f7f7f9] text-[#14142b] text-xs font-semibold hover:bg-[#e7e8ee] transition-colors cursor-pointer"
                  >
                    غير الممسوحة ({unscannedCount})
                  </button>
                </div>

                {resetId === c.id ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={resetPass}
                      onChange={(e) => setResetPass(e.target.value)}
                      placeholder="الرمز السري الجديد"
                      dir="ltr"
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-sm font-num focus:outline-none focus:border-[#d40000]"
                    />
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleResetSubmit(c)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#14142b] text-white text-xs font-semibold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetId(null);
                        setResetPass('');
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-[#f7f7f9] text-[#14142b] text-xs font-semibold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleSettleClick(c.id)}
                      className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        settleArmed === c.id
                          ? 'bg-[#065f46] text-white'
                          : 'bg-white border border-[#e7e8ee] text-[#14142b] hover:bg-[#f7f7f9]'
                      }`}
                    >
                      {settleArmed === c.id ? 'تأكيد التسوية' : 'تسوية'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetId(c.id);
                        setResetPass(generateSimplePasscode());
                      }}
                      className="min-h-[40px] px-2 rounded-xl bg-white border border-[#e7e8ee] text-[#14142b] text-xs font-semibold hover:bg-[#f7f7f9] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      تغيير الرمز
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteClick(c)}
                      className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        deleteArmed === c.id
                          ? 'bg-[#991b1b] text-white'
                          : 'bg-white border border-[#e7e8ee] text-[#991b1b] hover:bg-[#fef2f2]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deleteArmed === c.id ? 'تأكيد' : 'حذف'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
