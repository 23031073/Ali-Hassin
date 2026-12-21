import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Lock, UserCheck } from 'lucide-react';
import { apiRequest, setSessionToken } from '../api';
import type { AuthUser } from '../types';

interface AuthGateProps {
  needsManagerSetup: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthGate({ needsManagerSetup, onAuthenticated }: AuthGateProps) {
  const [roleTab, setRoleTab] = useState<'manager' | 'courier'>('manager');
  const [managerCode, setManagerCode] = useState('');
  const [courierUser, setCourierUser] = useState('');
  const [courierCode, setCourierCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [setupMode, setSetupMode] = useState(needsManagerSetup);

  const handleManagerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pass = managerCode.trim();
    if (!pass) {
      setErr('يرجى إدخال رمز المدير.');
      return;
    }

    setBusy(true);
    setErr('');
    try {
      const endpoint = setupMode ? '/api/auth/setup-manager' : '/api/auth/manager-login';
      const res = await apiRequest<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode: pass }),
      });
      setSessionToken(res.token);
      setManagerCode('');
      onAuthenticated(res.user);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'رمز المدير غير صحيح.');
    } finally {
      setBusy(false);
    }
  };

  const handleCourierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = courierUser.trim().toLowerCase();
    const p = courierCode.trim();
    if (!u || !p) {
      setErr('يرجى إدخال اسم الدخول والرمز السري.');
      return;
    }

    setBusy(true);
    setErr('');
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>(
        '/api/auth/courier-login',
        {
          method: 'POST',
          body: JSON.stringify({ username: u, passcode: p }),
        }
      );
      setSessionToken(res.token);
      setCourierCode('');
      onAuthenticated(res.user);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'بيانات الدخول غير صحيحة.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col justify-center items-center px-4 py-10" dir="rtl">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#fff1f1] text-[#d40000] mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-extrabold text-[#d40000] tracking-tight">زمن للطلبات</h1>
          <p className="text-sm text-[#66687a] mt-1.5">
            نظام التوصيل المحمي برمز دخول — بدون حساب Google
          </p>
        </div>

        <div className="bg-white border border-[#e7e8ee] rounded-2xl p-6 sm:p-7 shadow-sm">
          {/* Segmented Role Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#f7f7f9] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setRoleTab('manager');
                setErr('');
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                roleTab === 'manager'
                  ? 'bg-white text-[#14142b] shadow-xs'
                  : 'text-[#66687a] hover:text-[#14142b]'
              }`}
            >
              دخول المدير
            </button>
            <button
              type="button"
              onClick={() => {
                setRoleTab('courier');
                setErr('');
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                roleTab === 'courier'
                  ? 'bg-white text-[#14142b] shadow-xs'
                  : 'text-[#66687a] hover:text-[#14142b]'
              }`}
            >
              دخول المندوب
            </button>
          </div>

          {roleTab === 'manager' ? (
            <form onSubmit={(e) => void handleManagerSubmit(e)} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#14142b]">
                  {setupMode ? 'تعيين رمز المدير لأول مرة' : 'أدخل رمز المدير'}
                </h2>
                <p className="text-xs text-[#66687a] mt-1 leading-relaxed">
                  {setupMode
                    ? 'اختر رمز الدخول الخاص بالمدير لحفظه بشكل مشفّر في الخادم واستخدامه في كل مرة.'
                    : 'لوحة التحكم بالطلبات وحسابات المناديب ورفع ملفات الإكسل مقفولة برمز المدير.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="manager-passcode"
                  className="block text-xs font-medium text-[#66687a] mb-1.5"
                >
                  رمز المدير
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#66687a] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="manager-passcode"
                    type={showPass ? 'text' : 'password'}
                    value={managerCode}
                    onChange={(e) => {
                      setManagerCode(e.target.value);
                      if (err) setErr('');
                    }}
                    placeholder={setupMode ? 'أدخل رمز المدير المطلوب' : '••••••••'}
                    dir="ltr"
                    autoComplete="off"
                    className="w-full min-h-[48px] pr-10 pl-11 py-2.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-base tracking-wider text-center focus:outline-none focus:border-[#d40000]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label="إظهار أو إخفاء الرمز"
                    className="w-9 h-9 rounded-lg text-[#66687a] hover:text-[#14142b] flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {err && (
                <div className="p-3 rounded-xl bg-[#fff1f1] text-[#990000] text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{err}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy
                  ? 'جارٍ التحقق...'
                  : setupMode
                  ? 'حفظ الرمز والدخول للمدير'
                  : 'فتح نسخة المدير'}
              </button>

              {setupMode && (
                <button
                  type="button"
                  onClick={() => setSetupMode(false)}
                  className="w-full text-xs text-[#66687a] hover:text-[#14142b] py-1 cursor-pointer"
                >
                  لدي رمز مُعيّن مسبقاً
                </button>
              )}
            </form>
          ) : (
            <form onSubmit={(e) => void handleCourierSubmit(e)} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#14142b]">دخول المندوب</h2>
                <p className="text-xs text-[#66687a] mt-1 leading-relaxed">
                  صفحة المندوبين مقفولة. أدخل اسم الدخول والرمز السري اللذين أعطاك إياهما المدير.
                </p>
              </div>

              <div>
                <label
                  htmlFor="courier-username"
                  className="block text-xs font-medium text-[#66687a] mb-1.5"
                >
                  اسم الدخول
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-[#66687a] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="courier-username"
                    type="text"
                    value={courierUser}
                    onChange={(e) => {
                      setCourierUser(e.target.value);
                      if (err) setErr('');
                    }}
                    placeholder="مثال: zm1234"
                    dir="ltr"
                    autoComplete="off"
                    className="w-full min-h-[46px] pr-10 pl-4 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="courier-passcode"
                  className="block text-xs font-medium text-[#66687a] mb-1.5"
                >
                  الرمز السري
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#66687a] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="courier-passcode"
                    type={showPass ? 'text' : 'password'}
                    value={courierCode}
                    onChange={(e) => {
                      setCourierCode(e.target.value);
                      if (err) setErr('');
                    }}
                    placeholder="••••••"
                    dir="ltr"
                    autoComplete="off"
                    className="w-full min-h-[46px] pr-10 pl-11 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-base tracking-wider focus:outline-none focus:border-[#d40000]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label="إظهار أو إخفاء الرمز"
                    className="w-9 h-9 rounded-lg text-[#66687a] hover:text-[#14142b] flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {err && (
                <div className="p-3 rounded-xl bg-[#fff1f1] text-[#990000] text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{err}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'جارٍ التحقق...' : 'فتح نسخة المندوب'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
