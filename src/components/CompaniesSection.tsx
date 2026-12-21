import React, { useState } from 'react';
import { Building2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { formatIQD, parseNumeric, type CompanyDoc } from '../types';

interface CompaniesSectionProps {
  companies: CompanyDoc[];
  onCreate: (payload: {
    name: string;
    ordersCount: number;
    amount: number;
    note: string;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    payload: { name: string; ordersCount: number; amount: number; note: string }
  ) => Promise<void>;
  onDelete: (company: CompanyDoc) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function CompaniesSection({
  companies,
  onCreate,
  onUpdate,
  onDelete,
  onNotify,
}: CompaniesSectionProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [ordersCount, setOrdersCount] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editOrders, setEditOrders] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');

  const [deleteArmed, setDeleteArmed] = useState<string | null>(null);

  const totalOrders = companies.reduce((s, c) => s + (c.ordersCount || 0), 0);
  const totalAmount = companies.reduce((s, c) => s + (c.amount || 0), 0);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      onNotify('يرجى إدخال اسم الشركة.');
      return;
    }
    setBusy(true);
    try {
      await onCreate({
        name: cleanName,
        ordersCount: parseNumeric(ordersCount),
        amount: parseNumeric(amount),
        note: note.trim(),
      });
      setName('');
      setOrdersCount('');
      setAmount('');
      setNote('');
      setShowAdd(false);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c: CompanyDoc) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditOrders(String(c.ordersCount || 0));
    setEditAmount(String(c.amount || 0));
    setEditNote(c.note || '');
  };

  const handleSaveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const cleanName = editName.trim();
    if (!cleanName) {
      onNotify('يرجى إدخال اسم الشركة.');
      return;
    }
    setBusy(true);
    try {
      await onUpdate(id, {
        name: cleanName,
        ordersCount: parseNumeric(editOrders),
        amount: parseNumeric(editAmount),
        note: editNote.trim(),
      });
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClick = async (c: CompanyDoc) => {
    if (deleteArmed !== c.id) {
      setDeleteArmed(c.id);
      window.setTimeout(() => setDeleteArmed((prev) => (prev === c.id ? null : prev)), 3200);
      return;
    }
    setDeleteArmed(null);
    await onDelete(c);
  };

  return (
    <section className="bg-white border border-[#e7e8ee] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#14142b] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#d40000]" />
            الشركات
          </h2>
          <p className="text-xs text-[#66687a] mt-0.5 font-num tabular-nums">
            {companies.length} شركة · {formatIQD(totalOrders)} طلب · {formatIQD(totalAmount)} IQD
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#d40000] text-white text-xs font-semibold hover:bg-[#b30000] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showAdd ? 'إغلاق' : 'إضافة شركة'}
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="pt-4 border-t border-[#e7e8ee] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#66687a] mb-1">
                اسم الشركة (إجباري)
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: شركة النور"
                required
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#66687a] mb-1">
                عدد الطلبات
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={ordersCount}
                onChange={(e) => setOrdersCount(e.target.value)}
                placeholder="0"
                dir="ltr"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#66687a] mb-1">
                حساب الشركة (IQD)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                dir="ltr"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] font-num text-sm focus:outline-none focus:border-[#d40000]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium text-[#66687a] mb-1">
                ملاحظة (اختياري)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="أي ملاحظة عن الشركة..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#e7e8ee] bg-white text-[#14142b] text-sm focus:outline-none focus:border-[#d40000]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-6 rounded-xl bg-[#14142b] text-white text-sm font-semibold hover:bg-[#2a2a48] transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {busy ? 'جارٍ الحفظ...' : 'حفظ الشركة'}
            </button>
          </div>
        </form>
      )}

      {companies.length === 0 ? (
        <div className="py-6 text-center text-sm text-[#66687a] border-t border-[#e7e8ee]">
          لا توجد شركات مضافة بعد. اضغط «إضافة شركة» لتسجيل اسم كل شركة وعدد طلباتها وحسابها.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {companies.map((c) => {
            const isEditing = editingId === c.id;
            if (isEditing) {
              return (
                <form
                  key={c.id}
                  onSubmit={(e) => void handleSaveEdit(e, c.id)}
                  className="bg-[#f7f7f9] border border-[#e7e8ee] rounded-2xl p-4 space-y-2.5"
                >
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="اسم الشركة"
                    required
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-sm font-semibold focus:outline-none focus:border-[#d40000]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editOrders}
                      onChange={(e) => setEditOrders(e.target.value)}
                      placeholder="الطلبات"
                      dir="ltr"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white font-num text-sm focus:outline-none focus:border-[#d40000]"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      placeholder="الحساب"
                      dir="ltr"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#e7e8ee] bg-white font-num text-sm focus:outline-none focus:border-[#d40000]"
                    />
                  </div>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="ملاحظة"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#e7e8ee] bg-white text-xs focus:outline-none focus:border-[#d40000]"
                  />
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 min-h-[38px] rounded-xl bg-[#d40000] text-white text-xs font-semibold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-[38px] px-4 rounded-xl bg-white border border-[#e7e8ee] text-[#14142b] text-xs font-semibold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={c.id}
                className="bg-[#f7f7f9] border border-[#e7e8ee] rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#14142b] truncate">{c.name}</div>
                    {c.note && (
                      <div className="text-xs text-[#66687a] truncate mt-0.5">{c.note}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      aria-label="تعديل الشركة"
                      className="w-8 h-8 rounded-lg bg-white border border-[#e7e8ee] text-[#14142b] flex items-center justify-center hover:bg-[#e7e8ee] transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteClick(c)}
                      aria-label="حذف الشركة"
                      className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        deleteArmed === c.id
                          ? 'bg-[#991b1b] text-white'
                          : 'bg-white border border-[#e7e8ee] text-[#991b1b] hover:bg-[#fef2f2]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deleteArmed === c.id && <span>تأكيد</span>}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#e7e8ee]">
                  <div>
                    <div className="text-[11px] text-[#66687a]">عدد الطلبات</div>
                    <div
                      className="font-num text-xl font-extrabold text-[#d40000] tabular-nums leading-tight mt-0.5"
                      dir="ltr"
                    >
                      {formatIQD(c.ordersCount)}
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="text-[11px] text-[#66687a]">الحساب</div>
                    <div
                      className="font-num text-lg font-extrabold text-[#14142b] tabular-nums leading-tight mt-0.5"
                      dir="ltr"
                    >
                      {formatIQD(c.amount)}{' '}
                      <span className="text-[10px] font-semibold text-[#66687a]">IQD</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
