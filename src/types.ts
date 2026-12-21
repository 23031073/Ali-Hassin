export type OrderStatusKey =
  | 'deliver'
  | 'delivered'
  | 'process'
  | 'partial'
  | 'postponed'
  | 'done'
  | 'returned'
  | 'await'
  | 'priceRej';

export type FilterKey = '' | OrderStatusKey | 'unscanned';

export interface StatusMeta {
  k: OrderStatusKey;
  t: string;
  c: string;
  softBg: string;
  text: string;
}

export const ORDER_STATUSES: StatusMeta[] = [
  { k: 'delivered', t: 'واصلة', c: '#10a37f', softBg: '#ecfdf5', text: '#065f46' },
  { k: 'process', t: 'قيد المعالجة', c: '#1e293b', softBg: '#f1f5f9', text: '#0f172a' },
  { k: 'partial', t: 'راجع جزئي', c: '#6d28d9', softBg: '#f5f3ff', text: '#4c1d95' },
  { k: 'postponed', t: 'مؤجلة', c: '#ea580c', softBg: '#fff7ed', text: '#9a3412' },
  { k: 'done', t: 'تمت المعالجة', c: '#475569', softBg: '#f8fafc', text: '#334155' },
  { k: 'returned', t: 'راجع مؤكد', c: '#991b1b', softBg: '#fef2f2', text: '#7f1d1d' },
  { k: 'await', t: 'بإنتظار موافقة التسليم', c: '#d97706', softBg: '#fffbeb', text: '#92400e' },
  { k: 'priceRej', t: 'تغيير سعر مرفوض', c: '#a21caf', softBg: '#fdf4ff', text: '#701a75' },
];

export const ALL_STATUSES: StatusMeta[] = [
  { k: 'deliver', t: 'قيد التسليم', c: '#d40000', softBg: '#fff1f1', text: '#990000' },
  ...ORDER_STATUSES,
];

export const STATUS_MAP: Record<string, StatusMeta> = Object.fromEntries(
  ALL_STATUSES.map((s) => [s.k, s])
);

export const UNSCANNED_META = {
  k: 'unscanned' as const,
  t: 'لم تُمسح بعد',
  c: '#ea580c',
  softBg: '#fff7ed',
  text: '#9a3412',
};

export const FIELD_LIMITS = {
  codeMax: 100,
  noteMax: 500,
  custMax: 150,
  phoneMax: 40,
  addrMax: 300,
  nameMax: 100,
  usernameMax: 40,
  passcodeMin: 4,
  passcodeMax: 64,
  amtMax: 100000000,
  feeMax: 1000000,
};

export interface AuthUser {
  role: 'manager' | 'courier';
  id: string;
  name: string;
  username: string;
}

export interface OrderDoc {
  code: string;
  st: OrderStatusKey;
  amt: number;
  fee: number;
  note: string;
  cust: string;
  phone: string;
  addr: string;
  cid: string;
  rc: boolean;
  xl: boolean;
  settled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CourierDoc {
  id: string;
  name: string;
  phone: string;
  username: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AppConfig {
  fee: number;
  ret: number;
  updatedAt: number;
}

export interface CompanyDoc {
  id: string;
  name: string;
  ordersCount: number;
  amount: number;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export function formatIQD(value: number | undefined | null): string {
  return Number(value || 0).toLocaleString('en-US');
}

export function parseNumeric(value: string | number | undefined | null): number {
  const n = Number(String(value ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseExcelAmount(value: unknown): number {
  const n = Math.round(parseFloat(String(value ?? '').replace(/[^\d.-]/g, '')) || 0);
  return Math.min(FIELD_LIMITS.amtMax, Math.max(0, n));
}

export function sanitizeCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, FIELD_LIMITS.codeMax);
}

export function generateSimplePasscode(): string {
  const digits = new Uint32Array(6);
  crypto.getRandomValues(digits);
  return Array.from(digits, (n) => String(n % 10)).join('');
}

export function generateUsername(): string {
  const digits = new Uint32Array(4);
  crypto.getRandomValues(digits);
  return 'zm' + Array.from(digits, (n) => String(n % 10)).join('');
}

export function dueOfOrder(order: OrderDoc, cfg: AppConfig): number {
  if (order.settled) return 0;
  if (order.st === 'delivered') return order.fee || 0;
  if (order.st === 'returned' || order.st === 'partial') return cfg.ret || 0;
  return 0;
}

export function orderTimestampMs(order: OrderDoc): number {
  return order.updatedAt || order.createdAt || 0;
}
